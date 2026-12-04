import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module.js';
import { GamesModule } from './games/games.module.js';
import { GenresModule } from './genres/genres.module.js';
import { PlatformsModule } from './platforms/platforms.module.js';
import { PublishersModule } from './publishers/publishers.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { RatingsModule } from './ratings/ratings.module.js';
import { HttpCacheInterceptor } from './common/http-cache.interceptor.js';

@Module({
  imports: [
    PrismaModule,
    GamesModule,
    GenresModule,
    PlatformsModule,
    PublishersModule,
    DashboardModule,
    RatingsModule,
  ],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpCacheInterceptor,
    },
  ],
})
export class AppModule {}
