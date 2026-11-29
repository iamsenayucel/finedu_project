import { RouterProvider } from 'react-router';
import { router } from './routes';
import ChatBot from '../components/ChatBot';
import ErrorBoundary from './components/ErrorBoundary';
import SessionLifecycle from './components/SessionLifecycle';

// Uygulamanın kökü. Üç parçayı burada bir araya getiriyorum:
//  - SessionLifecycle: ekranda bir şey çizmiyor; token süresi dolunca oturumu
//    kapatmakla görevli.
//  - RouterProvider: bütün sayfalar (bkz. routes.tsx).
//  - ChatBot: her sayfada sağ altta duran asistan. Router'ın DIŞINDA olduğu
//    için sayfa değişiminde yeniden mount olmuyor; giriş/çıkışı bu yüzden
//    api.ts'teki onAuthChange olayından takip ediyor.
// ErrorBoundary, beklenmedik bir render hatasında beyaz ekran yerine
// kullanıcıya düzgün bir hata sayfası göstermem için en dışta.
export default function App() {
  return (
    <ErrorBoundary>
      <SessionLifecycle />
      <RouterProvider router={router} />
      <ChatBot />
    </ErrorBoundary>
  );
}
