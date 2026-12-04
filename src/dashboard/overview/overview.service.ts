import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GetAverageScoresDTO } from './dto/get-average-scores.dto.js';
import { getTopGenreSalesDTO } from './dto/get-top-genre-sales.dto.js';
import { GetTotalGlobalSalesDTO } from './dto/get-total-global-sales.dto.js';
import { getSalesByRegionDTO } from './dto/get-sales-by-region.dto.js';
import { GetTop5PlatformsBySalesDTO } from './dto/get-top-5-platforms-by-sales.dto.js';
import { GetSalesByYearDTO } from './dto/get-sales-by-year.dto.js';
import { DashboardFiltersDTO } from '../dto/dashboard-filters.dto.js';
import { buildSalesWhere } from '../utils/build-sales-where.js';

@Injectable()
export class OverviewService {
  constructor(private readonly prisma: PrismaService) {}

  async getTotalGlobalSales(
    filters: DashboardFiltersDTO = {},
  ): Promise<GetTotalGlobalSalesDTO> {
    const result = await this.prisma.fact_game_sales.aggregate({
      _sum: {
        global_sales: true,
      },
      where: buildSalesWhere(filters),
    });
    return {
      global_sales: Number(result._sum.global_sales ?? 0),
    };
  }
  async getTopGenreSales(
    filters: DashboardFiltersDTO = {},
  ): Promise<getTopGenreSalesDTO> {
    const [topGenre] = await this.prisma.fact_game_sales.groupBy({
      by: ['genre_id'],
      _sum: {
        global_sales: true,
      },
      where: buildSalesWhere(filters, { genre_id: { not: null } }),
      orderBy: { _sum: { global_sales: 'desc' } },
      take: 1,
    });

    if (!topGenre || topGenre.genre_id === null) {
      return {
        genre_name: '',
        global_sales: 0,
      };
    }

    const genre = await this.prisma.dim_genres.findUnique({
      where: { id: topGenre.genre_id },
      select: { name: true },
    });

    return {
      genre_name: genre?.name ?? '',
      global_sales: Number(topGenre._sum.global_sales ?? 0),
    };
  }

  async getAverageScores(
    filters: DashboardFiltersDTO = {},
  ): Promise<GetAverageScoresDTO> {
    const result = await this.prisma.fact_game_sales.aggregate({
      _avg: {
        user_score: true,
        critic_score: true,
      },
      where: buildSalesWhere(filters),
    });

    return {
      userAverageScore: Number((result._avg.user_score ?? 0).toFixed(2)),
      criticAverageScore: Number((result._avg.critic_score ?? 0).toFixed(2)),
    };
  }

  async getSalesByYear(
    filters: DashboardFiltersDTO = {},
  ): Promise<GetSalesByYearDTO[]> {
    const result = await this.prisma.fact_game_sales.groupBy({
      by: 'year_of_release',
      _sum: {
        na_sales: true,
        eu_sales: true,
        jp_sales: true,
        global_sales: true,
        other_sales: true,
      },
      where: buildSalesWhere(filters, { year_of_release: { not: null } }),
      orderBy: { year_of_release: 'asc' },
    });
    return result.map((item) => ({
      year_of_release: item.year_of_release as number,
      na_sales: Number(item._sum.na_sales ?? 0),
      eu_sales: Number(item._sum.eu_sales ?? 0),
      jp_sales: Number(item._sum.jp_sales ?? 0),
      other_sales: Number(item._sum.other_sales ?? 0),
      global_sales: Number(item._sum.global_sales ?? 0),
    }));
  }

  async getSalesByRegion(
    filters: DashboardFiltersDTO = {},
  ): Promise<getSalesByRegionDTO> {
    const sales = await this.prisma.fact_game_sales.aggregate({
      _sum: {
        na_sales: true,
        eu_sales: true,
        jp_sales: true,
        other_sales: true,
        global_sales: true,
      },
      where: buildSalesWhere(filters),
    });

    const totalGlobalSales = Number(sales._sum.global_sales ?? 0);
    const formattedSales = {
      na_sales: Number(sales._sum.na_sales ?? 0),
      eu_sales: Number(sales._sum.eu_sales ?? 0),
      jp_sales: Number(sales._sum.jp_sales ?? 0),
      other_sales: Number(sales._sum.other_sales ?? 0),
    };

    const toPercentage = (regionSales: number) =>
      totalGlobalSales > 0 ? (regionSales / totalGlobalSales) * 100 : 0;

    return {
      na: {
        na_sales: formattedSales.na_sales,
        na_percentage: toPercentage(formattedSales.na_sales),
      },
      eu: {
        eu_sales: formattedSales.eu_sales,
        eu_percentage: toPercentage(formattedSales.eu_sales),
      },
      jp: {
        jp_sales: formattedSales.jp_sales,
        jp_percentage: toPercentage(formattedSales.jp_sales),
      },
      other: {
        other_sales: formattedSales.other_sales,
        other_percentage: toPercentage(formattedSales.other_sales),
      },
    };
  }

  async getTop5PlatformsByTotalSales(
    filters: DashboardFiltersDTO = {},
  ): Promise<GetTop5PlatformsBySalesDTO[]> {
    const platformSales = await this.prisma.fact_game_sales.groupBy({
      by: ['platform_id'],
      _sum: {
        global_sales: true,
      },
      where: buildSalesWhere(filters, { platform_id: { not: null } }),
      orderBy: { _sum: { global_sales: 'desc' } },
      take: 5,
    });

    const ids = platformSales
      .map((item) => item.platform_id)
      .filter((id): id is number => id !== null);

    if (ids.length === 0) {
      return [];
    }

    const platforms = await this.prisma.dim_platforms.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
      },
    });

    const platformNameById = new Map(
      platforms.map((platform) => [platform.id, platform.name]),
    );

    return platformSales.flatMap((item) => {
      const platformName =
        item.platform_id !== null
          ? platformNameById.get(item.platform_id)
          : undefined;
      if (!platformName) {
        return [];
      }

      return [
        {
          platform_name: platformName,
          global_sales: Number(item._sum.global_sales ?? 0),
        },
      ];
    });
  }
}
