import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import 'dotenv/config';

const clientConfig = { region: process.env.AWS_REGION };
if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
  clientConfig.credentials = {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  };
}

const client = new CognitoIdentityProviderClient(clientConfig);

export default client;