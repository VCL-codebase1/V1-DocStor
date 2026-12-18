import { Global, Module } from '@nestjs/common';
import { EMAIL_TRANSPORT_CLIENT, EmailService } from './email.service.js';

@Global()
@Module({
  providers: [{ provide: EMAIL_TRANSPORT_CLIENT, useValue: undefined }, EmailService],
  exports: [EmailService],
})
export class EmailModule {}
