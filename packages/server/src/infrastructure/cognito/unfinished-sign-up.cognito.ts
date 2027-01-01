import { Inject, Injectable } from '@nestjs/common';
import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
  UserNotFoundException,
} from '@aws-sdk/client-cognito-identity-provider';
import type { UnfinishedSignUpStore } from '../../domain/user';
import { COGNITO_CLIENT, USER_POOL_ID } from './cognito.provider';

@Injectable()
export class UnfinishedSignUpStoreCognito implements UnfinishedSignUpStore {
  constructor(
    @Inject(COGNITO_CLIENT) private client: CognitoIdentityProviderClient,
    @Inject(USER_POOL_ID) private userPoolId: string,
  ) {}

  async isUnfinished(email: string): Promise<boolean> {
    try {
      const user = await this.client.send(
        new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: email }),
      );
      // Exactly this status. Every other one belongs to an account someone can already use.
      return user.UserStatus === 'UNCONFIRMED';
    } catch (error) {
      if (error instanceof UserNotFoundException) return false;
      throw error;
    }
  }

  async delete(email: string): Promise<void> {
    try {
      await this.client.send(
        new AdminDeleteUserCommand({ UserPoolId: this.userPoolId, Username: email }),
      );
    } catch (error) {
      if (!(error instanceof UserNotFoundException)) throw error;
    }
  }
}
