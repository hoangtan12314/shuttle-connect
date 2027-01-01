import { Module } from '@nestjs/common';
import { AuthController } from '../../controller/auth';
import { DiscardUnfinishedSignUpUseCase } from '../../application/auth';
import { UNFINISHED_SIGN_UP_STORE } from '../../domain/user';
import { RATE_LIMITER } from '../../domain/shared/rate-limit';
import {
  CognitoClientProvider,
  UnfinishedSignUpStoreCognito,
  UserPoolIdProvider,
} from '../cognito';
import { RateLimiterDynamoDB } from '../dynamodb/repository/rate-limiter.repository';
import { DynamoDbClientProvider, TableNameProvider } from '../dynamodb/provider';

// Signed-out routes only, so no AuthModule (no guard, no token verifier) in this Lambda.
@Module({
  controllers: [AuthController],
  providers: [
    DiscardUnfinishedSignUpUseCase,
    CognitoClientProvider,
    UserPoolIdProvider,
    DynamoDbClientProvider,
    TableNameProvider,
    { provide: UNFINISHED_SIGN_UP_STORE, useClass: UnfinishedSignUpStoreCognito },
    { provide: RATE_LIMITER, useClass: RateLimiterDynamoDB },
  ],
})
export class SignUpModule {}
