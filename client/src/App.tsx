import { AppShell } from "@/components/AppShell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import CompaniesPage from "@/pages/CompaniesPage";
import CompanyDetailPage from "@/pages/CompanyDetailPage";
import ContactDetailPage from "@/pages/ContactDetailPage";
import ContactsPage from "@/pages/ContactsPage";
import DealDetailPage from "@/pages/DealDetailPage";
import DealsPage from "@/pages/DealsPage";
import NotFound from "@/pages/NotFound";
import Overview from "@/pages/Overview";
import SettingsPage from "@/pages/SettingsPage";
import TasksPage from "@/pages/TasksPage";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";

function Router() {
  return (
    <Switch>
      <Route path="/404" component={NotFound} />
      <Route>
        <AppShell>
          <Switch>
            <Route path="/" component={Overview} />
            <Route path="/deals" component={DealsPage} />
            <Route path="/deals/:id" component={DealDetailPage} />
            <Route path="/contacts" component={ContactsPage} />
            <Route path="/contacts/:id" component={ContactDetailPage} />
            <Route path="/companies" component={CompaniesPage} />
            <Route path="/companies/:id" component={CompanyDetailPage} />
            <Route path="/tasks" component={TasksPage} />
            <Route path="/settings" component={SettingsPage} />
            <Route component={NotFound} />
          </Switch>
        </AppShell>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster position="bottom-right" />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
