import { Switch, Route, Router, useParams } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { AuthGate } from "@/components/AuthGate";
import UsersPage from "@/pages/users";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import ProjectList from "@/pages/project-list";
import ProjectDetail from "@/pages/project-detail";
import SystemForm from "@/pages/system-form";
import ObservationForm from "@/pages/observation-form";
import ElevationView from "@/pages/elevation-view";
import ObservationGroupsPage from "@/pages/observation-groups";
import CapexPage from "@/pages/capex";
import Settings from "@/pages/settings";
import { PerplexityAttribution } from "@/components/PerplexityAttribution";

// Wrapper that forces ObservationForm to fully remount when the observation ID changes.
// Without this, React reuses the component and stale state from one observation
// bleeds into another (e.g. elevation pins, form fields).
function ObservationFormKeyed() {
  const { observationId } = useParams<{ observationId?: string }>();
  return <ObservationForm key={observationId || "new"} />;
}

function SystemFormKeyed() {
  const { systemId } = useParams<{ systemId?: string }>();
  return <SystemForm key={systemId || "new"} />;
}

function CapexPageKeyed() {
  const { projectId } = useParams<{ projectId?: string }>();
  return <CapexPage key={projectId || "none"} />;
}

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={ProjectList} />
      <Route path="/projects/:id" component={ProjectDetail} />
      <Route path="/projects/:projectId/systems/new" component={SystemFormKeyed} />
      <Route path="/projects/:projectId/systems/:systemId" component={SystemFormKeyed} />
      <Route path="/projects/:projectId/observations/new" component={ObservationFormKeyed} />
      <Route path="/projects/:projectId/observations/:observationId" component={ObservationFormKeyed} />
      <Route path="/projects/:id/groups" component={ObservationGroupsPage} />
      <Route path="/projects/:projectId/capex" component={CapexPageKeyed} />
      <Route path="/projects/:id/elevations/:elevationId" component={ElevationView} />
      <Route path="/settings" component={Settings} />
      <Route path="/users" component={UsersPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router hook={useHashLocation}>
          <div className="min-h-screen flex flex-col">
            <AuthGate>
              <main className="flex-1">
                <AppRouter />
              </main>
            </AuthGate>
            <footer className="py-3 px-4 text-center border-t">
              <PerplexityAttribution />
            </footer>
          </div>
        </Router>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
