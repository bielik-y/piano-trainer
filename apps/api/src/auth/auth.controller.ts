import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  LoginByEmail,
  RequestLoginCode,
  VerifyLoginCode,
  type LoginCodeSent,
  type Session,
} from '@piano/contracts';
import { parse } from '../common/parse.js';
import type { DeviceRecord } from '../devices/device-repository.js';
import { CurrentDevice, DeviceGuard } from '../devices/device.guard.js';
import { schemaRef } from '../swagger.js';
import { AuthService } from './auth.service.js';

const ERROR = { schema: schemaRef('ApiError') };

/** Вход по почте: код из письма привязывает устройство (его токен) к пользователю. */
@ApiTags('auth')
@ApiBearerAuth()
@ApiResponse({ status: 401, description: 'unauthorized — нет токена устройства', ...ERROR })
@UseGuards(DeviceGuard)
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get('session')
  @ApiOperation({
    summary: 'Кто вошёл на устройстве',
    description: 'user = null — вход не выполнен: библиотека отвечает 403 login_required.',
  })
  @ApiOkResponse({ schema: schemaRef('Session') })
  session(@CurrentDevice() device: DeviceRecord): Session {
    return this.auth.session(device);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Войти по почте',
    description:
      'Без кода из письма — пока приложением пользуются только свои (решение 2026-12-11). ' +
      'Привязывает устройство к пользователю с этой почтой (нет такого — создаётся); дальше как ' +
      'у verify: пьесы устройства переходят пользователю, новый получает стартовую библиотеку.',
  })
  @ApiBody({ schema: schemaRef('LoginByEmail') })
  @ApiOkResponse({ schema: schemaRef('Session') })
  @ApiResponse({ status: 400, description: 'invalid_request — неверная почта', ...ERROR })
  login(@CurrentDevice() device: DeviceRecord, @Body() body: unknown): Promise<Session> {
    return this.auth.login(device, parse(LoginByEmail, body).email);
  }

  @Post('code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Прислать код входа на почту',
    description:
      'Код из 6 цифр действует 10 минут и подходит только этому устройству. Новый код на ту же ' +
      'почту с этого устройства — не раньше чем через минуту; на одну почту — не больше 5 в час. ' +
      'Без SMTP_URL письмо не уходит, код пишется в лог API.',
  })
  @ApiBody({ schema: schemaRef('RequestLoginCode') })
  @ApiOkResponse({ schema: schemaRef('LoginCodeSent') })
  @ApiResponse({ status: 400, description: 'invalid_request — неверная почта', ...ERROR })
  @ApiResponse({ status: 429, description: 'too_many_requests', ...ERROR })
  @ApiResponse({ status: 503, description: 'mail_failed — письмо не ушло', ...ERROR })
  requestCode(@CurrentDevice() device: DeviceRecord, @Body() body: unknown): Promise<LoginCodeSent> {
    return this.auth.requestCode(device, parse(RequestLoginCode, body).email);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Войти по коду',
    description:
      'Верный код привязывает устройство к пользователю с этой почтой (нет такого — создаётся). ' +
      'Пьесы, созданные на устройстве до входа, переходят пользователю; новый пользователь без ' +
      'пьес получает стартовую библиотеку.',
  })
  @ApiBody({ schema: schemaRef('VerifyLoginCode') })
  @ApiOkResponse({ schema: schemaRef('Session') })
  @ApiResponse({
    status: 400,
    description: 'invalid_code — неверный код; code_expired — устарел или попытки кончились',
    ...ERROR,
  })
  verify(@CurrentDevice() device: DeviceRecord, @Body() body: unknown): Promise<Session> {
    const { email, code } = parse(VerifyLoginCode, body);
    return this.auth.verify(device, email, code);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Выйти', description: 'Устройство снова анонимное, данные остаются.' })
  @ApiNoContentResponse()
  logout(@CurrentDevice() device: DeviceRecord): void {
    this.auth.logout(device);
  }
}
