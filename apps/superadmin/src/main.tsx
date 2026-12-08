import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { router } from './router';
import { ThemeProvider } from './lib/theme';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5000,
    },
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'rgb(var(--nx-btn-primary-bg))',
              color: 'rgb(var(--nx-btn-primary-ink))',
              border: '1px solid rgb(var(--nx-border))',
              fontSize: '13px',
              borderRadius: '10px',
              padding: '10px 14px',
            },
            success: {
              iconTheme: {
                primary: 'rgb(var(--nx-accent))',
                secondary: 'rgb(var(--nx-btn-primary-ink))',
              },
            },
            error: {
              iconTheme: {
                primary: '#EF4444',
                secondary: 'rgb(var(--nx-btn-primary-ink))',
              },
            },
          }}
        />
      </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>
);
