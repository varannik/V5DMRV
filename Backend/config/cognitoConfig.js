import { CognitoUserPool } from 'amazon-cognito-identity-js';
import 'dotenv/config';

const poolData = {
  REGION: process.env.AWS_REGION,
  UserPoolId: process.env.COGNITO_USER_POOL_ID,
  ClientId: process.env.COGNITO_CLIENT_ID,
};

const userPool = new CognitoUserPool(poolData);

export { userPool, CognitoUserPool as AmazonCognitoIdentity };