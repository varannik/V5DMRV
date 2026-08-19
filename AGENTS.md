## Project Summary
MinRV is an AI-powered Digital MRV (Monitoring, Reporting, and Verification) platform for carbon removal initiatives. It orchestrates and monitors carbon offset projects, providing real-time tracking, AI analytics, and verified carbon credits.

## Tech Stack
- **Frontend**: Next.js (App Router), React, Ant Design, CSS Modules
- **Backend**: Node.js, Express, Bun
- **Database**: PostgreSQL (Supabase), AWS Cognito (Auth)
- **Infrastructure**: AWS (Cognito, S3), Docker (for DQA service)

## Architecture
- **Frontend**: Located in `/Frontend`. Uses React Server Components and Client Components for interactivity. Styled with CSS Modules and Ant Design.
- **Backend**: Located in `/Backend`. Express server handling API requests, methodology calculations, and user management.
- **DQA Service**: Located in `/DQA new`. Python-based anomaly detection service.

## User Preferences
- **Theme**: Premium orange/clean aesthetic (using Space Grotesk/Baloo fonts where applicable).
- **Authentication**: Traditional email/password via AWS Cognito. SSO (Microsoft) has been removed.

## Project Guidelines
- **UI/UX**: Maintain a high-end, modern look with gradients, animations (clouds, CO2 bubbles), and glassmorphism.
- **Security**: Robust backend firewall with DDoS protection and threat tracking.

## Common Patterns
- **API Calls**: Uses a custom `apiClient` in the frontend with JWT token handling and auto-refresh logic.
- **Modals**: Prefers `antd` Modals for forms like Forgot Password and OTP verification.
