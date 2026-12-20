import { siteOrigins } from "./site";

export const userPool = new sst.aws.CognitoUserPool(
  "shuttle-connect-user-pool",
  {
    usernames: ["email"],
    domain: {
      prefix: $interpolate`shuttle-connect-${$app.stage}`,
    },
    transform: {
      userPool: {
        schemas: [
          {
            name: "name",
            attributeDataType: "String",
            required: true,
            mutable: true,
            stringAttributeConstraints: {
              minLength: "1",
              maxLength: "50",
            },
          },
        ],
      },
      
    },
  },
);

export const userPoolClient = userPool.addClient("Web", {
  transform: {
    client: {
      callbackUrls: siteOrigins.map((origin) => `${origin}/callback`),
      logoutUrls: siteOrigins,
      // Same answer for a wrong password and an unknown email, so the API doesn't reveal accounts.
      preventUserExistenceErrors: "ENABLED",
      allowedOauthFlows: ["code"],
      allowedOauthScopes: ["openid", "email", "profile"],
      allowedOauthFlowsUserPoolClient: true,
      supportedIdentityProviders: ["COGNITO"],
      explicitAuthFlows: [
        "ALLOW_USER_SRP_AUTH",
        "ALLOW_REFRESH_TOKEN_AUTH",
        ...($app.stage === "production" ? [] : ["ALLOW_USER_PASSWORD_AUTH"]),
      ]
    },
  },
});
