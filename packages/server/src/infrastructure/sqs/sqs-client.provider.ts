import { SQSClient } from '@aws-sdk/client-sqs';

export const SQS_CLIENT = Symbol('SQSClient');

export const SqsClientProvider = {
  provide: SQS_CLIENT,
  useFactory: (): SQSClient => new SQSClient({}), // region/credentials come from the Lambda env
};
