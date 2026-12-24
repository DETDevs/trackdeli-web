import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from 'ui';
import { DynamicIslandToaster } from './components/DynamicIslandToaster';
import { ChunkLoadErrorBoundary } from './components/common/ChunkLoadErrorBoundary';
import router from './router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ChunkLoadErrorBoundary>
          <RouterProvider router={router} future={{ v7_startTransition: true }} />
        </ChunkLoadErrorBoundary>
        <DynamicIslandToaster />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

export default App;
