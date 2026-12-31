import { ApprovalsController } from './approvals/approvals.controller.js';
import { ApprovalsService } from './approvals/approvals.service.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { TenantAdminModule } from '../tenant-admin/tenant-admin.module.js';
import { DocumentAccessAdminService } from './document-access-admin.service.js';
import { DocumentAccessController } from './document-access.controller.js';
import { DocumentAccessService } from './document-access.service.js';
import { DocumentConfigController } from './document-config.controller.js';
import { DocumentConfigService } from './document-config.service.js';
import { DocumentJobWorkerService } from './document-job-worker.service.js';
import { DocumentProcessingService } from './document-processing.service.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { FileValidationService } from './file-validation.service.js';
import { LibrariesFoldersController } from './libraries-folders.controller.js';
import { LibrariesFoldersService } from './libraries-folders.service.js';
import { MalwareScannerService } from './malware-scanner.service.js';
import { SupabaseStorageService } from './supabase-storage.service.js';
import { UploadsFilesController } from './uploads-files.controller.js';
import { UploadsFilesService } from './uploads-files.service.js';
import { ReviewExpiryController } from './review-expiry/review-expiry.controller.js';
import { ReviewExpiryService } from './review-expiry/review-expiry.service.js';
import { RecordsController } from './records/records.controller.js';
import { RecordsService } from './records/records.service.js';

@Module({
  imports: [DatabaseModule, AuthModule, TenantAdminModule],
  controllers: [
    ApprovalsController,
    ReviewExpiryController,
    RecordsController,
    LibrariesFoldersController,
    DocumentConfigController,
    DocumentsController,
    UploadsFilesController,
    DocumentAccessController,
  ],
  providers: [
    ApprovalsService,
    ReviewExpiryService,
    RecordsService,
    SupabaseStorageService,
    FileValidationService,
    MalwareScannerService,
    DocumentProcessingService,
    DocumentJobWorkerService,
    DocumentAccessService,
    LibrariesFoldersService,
    DocumentConfigService,
    DocumentsService,
    UploadsFilesService,
    DocumentAccessAdminService,
  ],
  exports: [
    SupabaseStorageService,
    FileValidationService,
    MalwareScannerService,
    DocumentProcessingService,
    DocumentJobWorkerService,
    DocumentAccessService,
  ],
})
export class DocumentsModule {}
