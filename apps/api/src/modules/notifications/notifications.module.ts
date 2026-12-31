import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DocumentJobWorkerService } from '../documents/document-job-worker.service.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { EmailModule } from '../email/email.module.js';
import { TenantAdminModule } from '../tenant-admin/tenant-admin.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { WebPushService } from './web-push.service.js';

@Module({
  imports: [DatabaseModule, AuthModule, TenantAdminModule, EmailModule, DocumentsModule],
  controllers: [NotificationsController],
  providers: [WebPushService, NotificationsService],
  exports: [WebPushService, NotificationsService],
})
export class NotificationsModule implements OnModuleInit {
  constructor(
    @Inject(DocumentJobWorkerService)
    private readonly worker: DocumentJobWorkerService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.worker.registerJobHandler('deliver_notification', async (job) => {
      const notificationId = job.payload?.notificationId;
      if (typeof notificationId !== 'string') {
        throw new Error('Missing notificationId in job payload.');
      }
      await this.notifications.deliverNotificationJob(job.tenant_id, notificationId);
    });
  }
}
