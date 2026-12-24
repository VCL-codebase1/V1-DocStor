import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import {
  notificationListQuerySchema,
  registerPushSubscriptionSchema,
  unregisterPushSubscriptionSchema,
  updateNotificationPreferencesSchema,
} from '@v1-docstor/contracts';
import { CurrentPrincipal } from '../auth/auth.decorators.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notifications')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer session.' })
@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly service: NotificationsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the current member notifications and unread count' })
  listNotifications(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const parsed = notificationListQuerySchema.safeParse(rawQuery);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid notification query.',
      });
    }
    return this.service.listNotifications(principal, parsed.data);
  }

  @Post(':notificationId/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markNotificationRead(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Param('notificationId', new ParseUUIDPipe()) notificationId: string,
  ) {
    return this.service.markRead(principal, notificationId);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark all unread notifications as read for the current member' })
  markAllNotificationsRead(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.markAllRead(principal);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification channel preferences and Web Push configuration' })
  getNotificationPreferences(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    return this.service.getPreferences(principal);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update notification channel preferences for the current member' })
  updateNotificationPreferences(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = updateNotificationPreferencesSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid notification preferences.',
      });
    }
    return this.service.updatePreferences(principal, parsed.data);
  }

  @Post('push-subscriptions')
  @ApiOperation({ summary: 'Register an opt-in browser Web Push subscription for this device' })
  registerPushSubscription(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = registerPushSubscriptionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid push subscription payload.',
      });
    }
    return this.service.registerPushSubscription(principal, parsed.data);
  }

  @Post('push-subscriptions/unsubscribe')
  @ApiOperation({ summary: 'Unregister a browser Web Push subscription for the current member' })
  unregisterPushSubscription(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = unregisterPushSubscriptionSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid unsubscribe payload.',
      });
    }
    return this.service.unregisterPushSubscription(principal, parsed.data.endpoint);
  }
}
