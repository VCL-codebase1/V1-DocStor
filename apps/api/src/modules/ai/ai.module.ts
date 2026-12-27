import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { TenantAdminModule } from '../tenant-admin/tenant-admin.module.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import { GeminiClientService } from './gemini-client.service.js';

@Module({
  imports: [DatabaseModule, AuthModule, TenantAdminModule, DocumentsModule],
  controllers: [AiController],
  providers: [GeminiClientService, AiService],
  exports: [GeminiClientService, AiService],
})
export class AiModule {}
