import { Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { GetGamesDTO } from './dto/get-games.dto.js';
import { GameFromDb } from './types/game-from-db.js';

const GAME_SELECT = {
  id: true,
  name: true,
  year_of_release: true,
  dim_platforms: { select: { name: true } },
  dim_genres: { select: { name: true } },
  dim_publishers: { select: { name: true } },
  dim_ratings: { select: { name: true } },
  na_sales: true,
  eu_sales: true,
  jp_sales: true,
  other_sales: true,
  global_sales: true,
  critic_score: true,
  critic_count: true,
  user_score: true,
  user_count: true,
};
@Injectable()
export class GamesService {
  constructor(private readonly prisma: PrismaService) {}

  private formatGame(game: GameFromDb): GetGamesDTO {
    const newGame = {
      id: game.id,
      name: game.name,
      year_of_release: game.year_of_release,
      platform_name: game.dim_platforms?.name ?? null,
      genre_name: game.dim_genres?.name ?? null,
      publisher_name: game.dim_publishers?.name ?? null,
      rating: game.dim_ratings?.name ?? null,
      na_sales: Number(game.na_sales ?? 0),
      eu_sales: Number(game.eu_sales ?? 0),
      jp_sales: Number(game.jp_sales ?? 0),
      other_sales: Number(game.other_sales ?? 0),
      global_sales: Number(game.global_sales ?? 0),
      critic_score: game.critic_score,
      critic_count: game.critic_count,
      user_score: game.user_score,
      user_count: game.user_count,
    };
    return newGame;
  }

  private getOrderBy(
    sortBy?: string,
    order?: 'asc' | 'desc',
  ): Prisma.fact_game_salesOrderByWithRelationInput {
    const sortOrder: 'asc' | 'desc' = order === 'asc' ? 'asc' : 'desc';

    switch (sortBy) {
      case 'name':
        return { name: sortOrder };
      case 'platform':
        return { dim_platforms: { name: sortOrder } };
      case 'year_of_release':
        return { year_of_release: { sort: sortOrder, nulls: 'last' } };
      case 'genre':
        return { dim_genres: { name: sortOrder } };
      case 'publisher':
        return { dim_publishers: { name: sortOrder } };
      case 'na_sales':
        return { na_sales: { sort: sortOrder, nulls: 'last' } };
      case 'eu_sales':
        return { eu_sales: { sort: sortOrder, nulls: 'last' } };
      case 'jp_sales':
        return { jp_sales: { sort: sortOrder, nulls: 'last' } };
      case 'other_sales':
        return { other_sales: { sort: sortOrder, nulls: 'last' } };
      case 'critic_score':
        return { critic_score: { sort: sortOrder, nulls: 'last' } };
      case 'user_score':
        return { user_score: { sort: sortOrder, nulls: 'last' } };
      case 'global_sales':
      default:
        return { global_sales: { sort: sortOrder, nulls: 'last' } };
    }
  }

  private parseFilterList(value?: string): string[] | undefined {
    if (!value?.trim()) {
      return undefined;
    }

    const items = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    return items.length > 0 ? items : undefined;
  }

  private buildWhere(
    publisher?: string,
    genre?: string,
    platform?: string,
    rating?: string,
    yearFrom?: number,
    yearTo?: number,
    criticMin?: number,
    criticMax?: number,
    search?: string,
  ): Prisma.fact_game_salesWhereInput {
    const publishers = this.parseFilterList(publisher);
    const genres = this.parseFilterList(genre);
    const platforms = this.parseFilterList(platform);
    const ratings = this.parseFilterList(rating);
    const trimmedSearch = search?.trim();

    return {
      ...(publishers
        ? {
            dim_publishers: {
              name:
                publishers.length === 1 ? publishers[0] : { in: publishers },
            },
          }
        : {}),
      ...(genres
        ? {
            dim_genres: {
              name: genres.length === 1 ? genres[0] : { in: genres },
            },
          }
        : {}),
      ...(platforms
        ? {
            dim_platforms: {
              name: platforms.length === 1 ? platforms[0] : { in: platforms },
            },
          }
        : {}),
      ...(ratings
        ? {
            dim_ratings: {
              name: ratings.length === 1 ? ratings[0] : { in: ratings },
            },
          }
        : {}),
      ...(yearFrom !== undefined || yearTo !== undefined
        ? {
            year_of_release: {
              ...(yearFrom !== undefined ? { gte: yearFrom } : {}),
              ...(yearTo !== undefined ? { lte: yearTo } : {}),
            },
          }
        : {}),
      ...(criticMin !== undefined || criticMax !== undefined
        ? {
            critic_score: {
              ...(criticMin !== undefined ? { gte: criticMin } : {}),
              ...(criticMax !== undefined ? { lte: criticMax } : {}),
            },
          }
        : {}),
      ...(trimmedSearch
        ? {
            OR: [
              { name: { contains: trimmedSearch, mode: 'insensitive' } },
              {
                dim_publishers: {
                  name: { contains: trimmedSearch, mode: 'insensitive' },
                },
              },
              {
                dim_genres: {
                  name: { contains: trimmedSearch, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };
  }

  async getAll(
    publisher?: string,
    genre?: string,
    platform?: string,
    rating?: string,
    yearFrom?: number,
    yearTo?: number,
    criticMin?: number,
    criticMax?: number,
    search?: string,
    limit?: number,
    page?: number,
    sortBy?: string,
    order?: 'asc' | 'desc',
  ) {
    const currentPage = page && page > 0 ? page : 1;
    const pageSize = limit && limit > 0 ? limit : 10;
    const skip = (currentPage - 1) * pageSize;
    const orderBy = this.getOrderBy(sortBy, order);
    const where = this.buildWhere(
      publisher,
      genre,
      platform,
      rating,
      yearFrom,
      yearTo,
      criticMin,
      criticMax,
      search,
    );

    const [games, total] = await Promise.all([
      this.prisma.fact_game_sales.findMany({
        select: GAME_SELECT,
        where,
        orderBy,
        take: pageSize,
        skip,
      }),
      this.prisma.fact_game_sales.count({ where }),
    ]);

    return {
      data: games.map((game) => this.formatGame(game)),
      total: total,
    };
  }

  async exportCsv(
    publisher?: string,
    genre?: string,
    platform?: string,
    rating?: string,
    yearFrom?: number,
    yearTo?: number,
    criticMin?: number,
    criticMax?: number,
    search?: string,
    sortBy?: string,
    order?: 'asc' | 'desc',
  ): Promise<StreamableFile> {
    const orderBy = this.getOrderBy(sortBy, order);
    const where = this.buildWhere(
      publisher,
      genre,
      platform,
      rating,
      yearFrom,
      yearTo,
      criticMin,
      criticMax,
      search,
    );
    const games = await this.prisma.fact_game_sales.findMany({
      select: GAME_SELECT,
      where,
      orderBy,
    });

    const escapeCsv = (value: string | number | null | undefined) => {
      const text = value === null || value === undefined ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };

    const header =
      'ID,Nome,Plataforma,Ano,Genero,Publicadora,Classificacao,Vendas NA,Vendas EU,Vendas JP,Outras Vendas,Vendas Globais,Nota Critica,Nota Usuario';

    const rows = games.map((raw) => {
      const game = this.formatGame(raw);
      return [
        game.id,
        escapeCsv(game.name),
        escapeCsv(game.platform_name),
        game.year_of_release ?? '',
        escapeCsv(game.genre_name),
        escapeCsv(game.publisher_name),
        escapeCsv(game.rating),
        game.na_sales,
        game.eu_sales,
        game.jp_sales,
        game.other_sales,
        game.global_sales,
        game.critic_score ?? '',
        game.user_score ?? '',
      ].join(',');
    });

    const csvContent = [header, ...rows].join('\n');

    return new StreamableFile(Buffer.from('\uFEFF' + csvContent, 'utf-8'), {
      type: 'text/csv; charset=utf-8',
      disposition: 'attachment; filename="jogos-export.csv"',
    });
  }

  async getById(id: number): Promise<GetGamesDTO> {
    const game = await this.prisma.fact_game_sales.findUnique({
      select: GAME_SELECT,
      where: { id },
    });
    if (!game) {
      throw new NotFoundException(`Jogo com id ${id} não encontrado`);
    }

    return this.formatGame(game);
  }
}
