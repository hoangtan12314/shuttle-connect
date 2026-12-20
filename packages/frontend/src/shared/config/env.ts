// shared/config: typed import.meta.env access (VITE_API_URL, VITE_COGNITO_*).
export const CONFIG = {
  apiUrl: import.meta.env.VITE_API_URL,
  cognitoUserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
  cognitoClientId: import.meta.env.VITE_COGNITO_CLIENT_ID,
};
