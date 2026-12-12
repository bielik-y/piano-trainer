import { Body, Controller, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SaveAttempts, type SavedAttempts } from '@piano/contracts';
import { parse } from '../common/parse.js';
import { CurrentUser, UserGuard, type RequestUser } from '../devices/device.guard.js';
import { schemaRef } from '../swagger.js';
import { AttemptsService } from './attempts.service.js';

const ERROR = { schema: schemaRef('ApiError') };

@ApiTags('attempts')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'unauthorized — нет токена устройства', ...ERROR })
@ApiResponse({ status: 403, description: 'login_required — не выполнен вход по почте', ...ERROR })
@UseGuards(UserGuard)
@Controller('attempts')
export class AttemptsController {
  constructor(@Inject(AttemptsService) private readonly attempts: AttemptsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Сохранить попытки разучивания',
    description:
      'Очередь неотправленных попыток с устройства, до 50 за раз. Журнал append-only: повтор ' +
      'того же id ничего не меняет и снова приходит в saved. Попытки чужой или несуществующей ' +
      'пьесы — в rejected; оба списка можно убрать из очереди. У пьесы с новыми попытками ' +
      'меняются lastPracticedAt, updatedAt и progress.',
  })
  @ApiBody({ schema: schemaRef('SaveAttempts') })
  @ApiOkResponse({ schema: schemaRef('SavedAttempts') })
  @ApiResponse({ status: 400, description: 'invalid_request', ...ERROR })
  save(@CurrentUser() user: RequestUser, @Body() body: unknown): SavedAttempts {
    return this.attempts.save(user.userId, parse(SaveAttempts, body).attempts);
  }
}
