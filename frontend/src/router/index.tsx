import { createBrowserRouter, Navigate } from "react-router-dom";
import { AuthLayout } from "../layouts/authLayout";
import { LoginPage } from "../pages/loginPage";
import { RegisterPage } from "../pages/registerPage";
import { CheckEmailPage } from "../pages/checkEmailPage";

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/register/check-email", element: <CheckEmailPage /> },
    ],
  },
  {
    path: "*",
    element: <Navigate to="/login" replace />,
  },
]);
