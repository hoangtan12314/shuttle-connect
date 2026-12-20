import type { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { SkillLevel } from '@shuttle-connect/types';
import { UserRepositoryDynamoDB } from './user.repository';

describe('UserRepositoryDynamoDB.completeOnboarding', () => {
  const run = async (fields: { fullName?: string; skillLevel: SkillLevel }) => {
    const send = jest.fn().mockResolvedValue({ Attributes: { PK: 'USER#u1', created_at: 1 } });
    await new UserRepositoryDynamoDB(
      { send } as unknown as DynamoDBDocumentClient,
      'table',
    ).completeOnboarding('u1', fields);
    const [[command]] = send.mock.calls as [[UpdateCommand]];
    return command.input;
  };

  it('leaves the stored name alone when none is given', async () => {
    const input = await run({ skillLevel: SkillLevel.BEGINNER });

    expect(input.UpdateExpression).not.toContain('full_name');
    expect(input.ExpressionAttributeValues).not.toHaveProperty(':fullName');
  });

  it('writes a given name', async () => {
    const input = await run({ fullName: 'An', skillLevel: SkillLevel.BEGINNER });

    expect(input.UpdateExpression).toContain('full_name = :fullName');
    expect(input.ExpressionAttributeValues).toHaveProperty(':fullName', 'An');
  });
});
