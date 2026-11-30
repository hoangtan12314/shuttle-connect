import { ExpressAdapter } from '@nestjs/platform-express';
import { Context, Handler } from 'aws-lambda';
import express from 'express';
import serverlessExpress from '@codegenie/serverless-express';
import { SessionModule } from '../../ioc';
import { bootstrapNestApp } from './config.lambda';

let cachedServer: Handler;

async function bootstrapServer(): Promise<Handler> {
  const expressApp = express();
  const adapter = new ExpressAdapter(expressApp);

  await bootstrapNestApp(SessionModule, adapter);

  return serverlessExpress({
    app: expressApp,
  });
}

// Two parameters only: the Node.js 24 Lambda runtime rejects a handler that declares a callback
// (Runtime.CallbackHandlerDeprecated), even an unused one. `sst dev` doesn't show this.
export const handler: Handler = async (event: any, context: Context) => {
  cachedServer = cachedServer ?? (await bootstrapServer());
  return cachedServer(event, context, () => {});
};
