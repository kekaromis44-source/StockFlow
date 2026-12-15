import { lazy } from "react";
import { Navigate, Outlet, createBrowserRouter, useLocation } from "react-router-dom";
import { LoadingScreen } from "@/components/common/LoadingScreen";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/hooks/use-auth";
import { AuthLayout } from "@/features/auth/AuthLayout";

const LoginPage = lazy(() =>
  import("@/features/auth/LoginPage").then((module) => ({ default: module.LoginPage })),
);
const SetupPage = lazy(() =>
  import("@/features/auth/SetupPage").then((module) => ({ default: module.SetupPage })),
);
const InvitePage = lazy(() =>
  import("@/features/auth/InvitePage").then((module) => ({ default: module.InvitePage })),
);
const DashboardPage = lazy(() =>
  import("@/features/dashboard/DashboardPage").then((module) => ({
    default: module.DashboardPage,
  })),
);
const ReportsPage = lazy(() =>
  import("@/features/reports/ReportsPage").then((module) => ({
    default: module.ReportsPage,
  })),
);
const ProductsPage = lazy(() =>
  import("@/features/products/ProductsPage").then((module) => ({ default: module.ProductsPage })),
);
const ProductDetailPage = lazy(() =>
  import("@/features/products/ProductDetailPage").then((module) => ({
    default: module.ProductDetailPage,
  })),
);
const ProductFormPage = lazy(() =>
  import("@/features/products/ProductFormPage").then((module) => ({
    default: module.ProductFormPage,
  })),
);
const CategoriesPage = lazy(() =>
  import("@/features/categories/CategoriesPage").then((module) => ({
    default: module.CategoriesPage,
  })),
);
const MovementsPage = lazy(() =>
  import("@/features/movements/MovementsPage").then((module) => ({
    default: module.MovementsPage,
  })),
);
const SuppliersPage = lazy(() =>
  import("@/features/suppliers/SuppliersPage").then((module) => ({
    default: module.SuppliersPage,
  })),
);
const SupplierDetailPage = lazy(() =>
  import("@/features/suppliers/SupplierDetailPage").then((module) => ({
    default: module.SupplierDetailPage,
  })),
);
const AlertsPage = lazy(() =>
  import("@/features/alerts/AlertsPage").then((module) => ({ default: module.AlertsPage })),
);
const SettingsPage = lazy(() =>
  import("@/features/settings/SettingsPage").then((module) => ({ default: module.SettingsPage })),
);
const ForbiddenPage = lazy(() =>
  import("@/features/errors/ForbiddenPage").then((module) => ({ default: module.ForbiddenPage })),
);
const NotFoundPage = lazy(() =>
  import("@/features/errors/NotFoundPage").then((module) => ({ default: module.NotFoundPage })),
);

function RequireAuth() {
  const { status } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return <LoadingScreen label="Restoring your session…" />;
  }
  if (status === "unauthenticated") {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <AuthLayout />,
    children: [
      { path: "/login", element: <LoginPage /> },
      { path: "/setup", element: <SetupPage /> },
      { path: "/invite/:token", element: <InvitePage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          {
            path: "/",
            element: <DashboardPage />,
            handle: { crumb: "Dashboard" },
          },
          {
            path: "reports",
            element: <ReportsPage />,
            handle: { crumb: "Reports" },
          },
          {
            path: "products",
            element: <Outlet />,
            handle: { crumb: "Products", to: "/products" },
            children: [
              { index: true, element: <ProductsPage /> },
              {
                path: "new",
                element: <ProductFormPage />,
                handle: { crumb: "New product" },
              },
              {
                path: ":productId",
                element: <ProductDetailPage />,
                handle: { crumb: "Product details" },
              },
              {
                path: ":productId/edit",
                element: <ProductFormPage />,
                handle: { crumb: "Edit product" },
              },
            ],
          },
          {
            path: "categories",
            element: <CategoriesPage />,
            handle: { crumb: "Categories" },
          },
          {
            path: "stock-movements",
            element: <MovementsPage />,
            handle: { crumb: "Stock Movements" },
          },
          {
            path: "suppliers",
            element: <Outlet />,
            handle: { crumb: "Suppliers", to: "/suppliers" },
            children: [
              { index: true, element: <SuppliersPage /> },
              {
                path: ":supplierId",
                element: <SupplierDetailPage />,
                handle: { crumb: "Supplier details" },
              },
            ],
          },
          {
            path: "alerts",
            element: <AlertsPage />,
            handle: { crumb: "Alerts" },
          },
          {
            path: "settings",
            element: <SettingsPage />,
            handle: { crumb: "Settings" },
          },
          {
            path: "403",
            element: <ForbiddenPage />,
            handle: { crumb: "Access denied" },
          },
          {
            path: "*",
            element: <NotFoundPage />,
            handle: { crumb: "Not found" },
          },
        ],
      },
    ],
  },
]);
