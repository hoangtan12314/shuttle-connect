import type { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { NotificationRepositoryDynamoDB } from './notification.repository';

describe('NotificationRepositoryDynamoDB.getReadAt', () => {
  it('reads the watermark consistently, so a read right after marking as read is current', async () => {
    const send = jest.fn().mockResolvedValue({ Item: { notifications_read_at: 1000 } });
    const repository = new NotificationRepositoryDynamoDB(
      { send } as unknown as DynamoDBDocumentClient,
      'table',
    );

    await expect(repository.getReadAt('user-1')).resolves.toEqual(new Date(1000));
    const [[command]] = send.mock.calls as [[GetCommand]];
    expect(command.input.ConsistentRead).toBe(true);
  });
});
