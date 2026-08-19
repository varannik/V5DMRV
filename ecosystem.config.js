module.exports = {
  apps: [
    {
      name: 'minrv-backend',
      script: 'server.js',
      cwd: '/home/mohammed/apps/backend',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
        PORT: 4000
      },
      error_file: '/home/mohammed/apps/logs/backend-error.log',
      out_file: '/home/mohammed/apps/logs/backend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      min_uptime: '3s',
      max_restarts: 15,
      restart_delay: 2000,
      kill_timeout: 5000,
      listen_timeout: 10000,
      wait_ready: false
    },
    {
      name: 'minrv-frontend',
      script: 'node_modules/.bin/next',
      args: 'start -p 3000',
      cwd: '/home/mohammed/apps/frontend',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
        PORT: 3000
      },
      error_file: '/home/mohammed/apps/logs/frontend-error.log',
      out_file: '/home/mohammed/apps/logs/frontend-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      min_uptime: '5s',
      max_restarts: 15,
      restart_delay: 2000,
      kill_timeout: 5000,
      listen_timeout: 10000,
      wait_ready: false
    }
  ]
};
