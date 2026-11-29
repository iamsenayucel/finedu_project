import { RouterProvider } from 'react-router';
import { router } from './routes';
import ChatBot from '../components/ChatBot';
import ErrorBoundary from './components/ErrorBoundary';
import SessionLifecycle from './components/SessionLifecycle';

export default function App() {
  return (
    <ErrorBoundary>
      <SessionLifecycle />
      <RouterProvider router={router} />
      <ChatBot />
    </ErrorBoundary>
  );
}
