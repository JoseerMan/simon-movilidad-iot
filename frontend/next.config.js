/** @type {import('next').NextConfig} */
const nextConfig = {
  // Modo standalone para el Dockerfile multistage
  output: 'standalone',

  // Proxy de API al backend para evitar CORS en desarrollo
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.NEXT_PUBLIC_API_URL || 'http://backend:8000'}/:path*`,
      },
    ];
  },

  // Variables de entorno expuestas al cliente
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
    NEXT_PUBLIC_WS_URL: process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000',
  },
};

module.exports = nextConfig;
