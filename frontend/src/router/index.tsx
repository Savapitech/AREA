import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AuthLayout } from '../layouts/authLayout';
import { MainLayout } from '../layouts/mainLayout';
import { LoginPage } from '../pages/loginPage';
import { RegisterPage } from '../pages/registerPage';
import { CheckEmailPage } from '../pages/checkEmailPage';
import { HomePage } from '../pages/homePage';
import { ProtectedRoute } from './protectedRoutes';
import { ConfirmPage } from '../pages/confirmPage';
import { WorkflowsPage } from '../pages/workflowPage';
import { BuilderPage } from '../pages/builderPage';
import { ServicesPage } from '../pages/servicesPage';
import { GoogleCallbackPage } from '../pages/googleCallbackPage';

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/google/callback', element: <GoogleCallbackPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/register/check-email', element: <CheckEmailPage /> },
      { path: '/confirm', element: <ConfirmPage /> },
    ],
  },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <MainLayout />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/workflows', element: <WorkflowsPage /> },
          { path: '/workflows/new', element: <BuilderPage /> },
          { path: '/workflows/:id', element: <BuilderPage /> },
          { path: '/services', element: <ServicesPage /> },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <Navigate to='/login' replace />,
  },
]);
