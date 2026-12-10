import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { loadOmrConfig } from './config.js';
import { setupSwagger } from './swagger.js';

// Секреты (SMTP_URL и др.) — в apps/api/.env, он не в git; образец — .env.example.
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter());
  await configureApp(app, loadOmrConfig());
  // Веб-версия в разработке ходит в API через прокси dev-сервера Expo (тот же origin), но с
  // EXPO_PUBLIC_API_URL или с другого хоста запросы идут с чужого origin. Доступ — по Bearer-токену
  // устройства, cookie нет, поэтому разрешаем любой origin.
  app.enableCors({ origin: true });
  setupSwagger(app);
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  const log = new Logger('Bootstrap');
  log.log(`API: http://localhost:${port}/v1`);
  log.log(`Swagger: http://localhost:${port}/docs`);
  log.log(`Данные OMR: ${loadOmrConfig().dataDir}`);
}
await bootstrap();
