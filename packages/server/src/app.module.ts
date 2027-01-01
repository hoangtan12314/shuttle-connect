import { Module } from '@nestjs/common';
import {
  SessionModule,
  CourtModule,
  RequestModule,
  UserModule,
  SignUpModule,
} from './infrastructure/ioc';

@Module({
  imports: [SessionModule, CourtModule, RequestModule, UserModule, SignUpModule],
})
export class AppModule {}
