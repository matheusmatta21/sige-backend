import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GetGenreSalesByRegionDTO } from './dto/get-genre-sales-by-region.dto.js';
import { DashboardFiltersDTO } from '../dto/dashboard-filters.dto.js';
import { buildSalesWhere } from '../utils/build-sales-where.js';

@Injectable()
export class SalesMapService {
  constructor(private readonly prisma: PrismaService) {}

  async getGenreSalesByRegion(
    filters: DashboardFiltersDTO = {},
  ): Promise<GetGenreSalesByRegionDTO[]> {
    const genreSales = await this.prisma.fact_game_sales.groupBy({
      by: ['genre_id'],
      _sum: {
        na_sales: true,
        eu_sales: true,
        jp_sales: true,
        global_sales: true,
        other_sales: true,
      },
      where: buildSalesWhere(filters, { genre_id: { not: null } }),
      orderBy: { _sum: { global_sales: 'desc' } },
    });

    const ids = genreSales
      .map((item) => item.genre_id)
      .filter((id): id is number => id !== null);

    if (ids.length === 0) {
      return [];
    }

    const genres = await this.prisma.dim_genres.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
      },
    });

    const genreNameById = new Map(genres.map((genre) => [genre.id, genre.name]));

    return genreSales.flatMap((item) => {
      const genreName =
        item.genre_id !== null ? genreNameById.get(item.genre_id) : undefined;
      if (!genreName) {
        return [];
      }

      return [
        {
          genre_name: genreName,
          sales: {
            na_sales: Number(item._sum.na_sales ?? 0),
            eu_sales: Number(item._sum.eu_sales ?? 0),
            jp_sales: Number(item._sum.jp_sales ?? 0),
            global_sales: Number(item._sum.global_sales ?? 0),
            other_sales: Number(item._sum.other_sales ?? 0),
          },
        },
      ];
    });
  }
}
