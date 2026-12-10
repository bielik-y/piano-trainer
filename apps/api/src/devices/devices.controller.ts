import { Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { DeviceRegistration } from '@piano/contracts';
import { schemaRef } from '../swagger.js';
import { DevicesService } from './devices.service.js';

@ApiTags('devices')
@Controller('devices')
export class DevicesController {
  constructor(@Inject(DevicesService) private readonly devices: DevicesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Зарегистрировать устройство',
    description:
      'Выдаёт анонимный токен. Приложение получает его при первом запуске и хранит в ' +
      'защищённом хранилище; задачи распознавания принадлежат устройству, а библиотека — ' +
      'пользователю после входа по почте (POST /v1/auth/code и /v1/auth/verify с этим ' +
      'токеном). Токен показывается только здесь. В Swagger: скопируйте token, нажмите ' +
      '**Authorize** и вставьте его.',
  })
  @ApiResponse({ status: 201, schema: schemaRef('DeviceRegistration') })
  register(): Promise<DeviceRegistration> {
    return this.devices.register();
  }
}
