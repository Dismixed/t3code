import { createFileRoute } from "@tanstack/react-router";

import { TasksPage } from "../components/backlog/TasksPage";
import { tasksSearchFromUrl } from "../components/backlog/tasks.logic";

export const Route = createFileRoute("/_chat/tasks")({
  validateSearch: tasksSearchFromUrl,
  component: TasksPage,
});
