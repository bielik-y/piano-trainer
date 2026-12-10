import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  createParamDecorator,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { ApiException } from '../common/api-exception.js';
import type { DeviceRecord } from './device-repository.js';
import { DevicesService } from './devices.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Устройство из токена; есть у запросов под DeviceGuard. */
    device?: DeviceRecord;
  }
}

const BEARER = /^Bearer\s+(\S+)$/i;

/** Пропускает запрос только с действующим токеном устройства (`Authorization: Bearer …`). */
@Injectable()
export class DeviceGuard implements CanActivate {
  constructor(@Inject(DevicesService) private readonly devices: DevicesService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<FastifyRequest>();
    const token = BEARER.exec(req.headers.authorization ?? '')?.[1];
    const device = token ? this.devices.authenticate(token) : null;
    if (!device) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'unauthorized',
        token
          ? 'Токен устройства не найден: получите новый через POST /v1/devices'
          : 'Нужен заголовок Authorization: Bearer <токен> из POST /v1/devices',
      );
    }
    req.device = device;
    return true;
  }
}

/** Кто делает запрос под UserGuard: пользователь и устройство, с которого он вошёл. */
export interface RequestUser {
  userId: string;
  deviceId: string;
}

/**
 * Как DeviceGuard, но ещё требует вход по почте. Без входа — 403 login_required (не 401: на 401
 * приложение считает токен потерянным и регистрирует устройство заново).
 */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(@Inject(DeviceGuard) private readonly deviceGuard: DeviceGuard) {}

  canActivate(context: ExecutionContext): boolean {
    this.deviceGuard.canActivate(context);
    const device = context.switchToHttp().getRequest<FastifyRequest>().device;
    if (!device?.userId) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'login_required',
        'Нужен вход по почте: POST /v1/auth/code, затем POST /v1/auth/verify',
      );
    }
    return true;
  }
}

/** Пользователь текущего запроса. Только в обработчиках под UserGuard. */
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const device = context.switchToHttp().getRequest<FastifyRequest>().device;
  if (!device?.userId) throw new Error('CurrentUser без UserGuard');
  return { userId: device.userId, deviceId: device.id } satisfies RequestUser;
});

/** Устройство текущего запроса. Только в обработчиках под DeviceGuard. */
export const CurrentDevice = createParamDecorator((_: unknown, context: ExecutionContext) => {
  const device = context.switchToHttp().getRequest<FastifyRequest>().device;
  if (!device) throw new Error('CurrentDevice без DeviceGuard');
  return device;
});
