import type { ProductivityReport, ReportRenderer } from "../types.js";

export class TextReportRenderer implements ReportRenderer {
  render(report: ProductivityReport): string {
    const lines = [
      `Отчет продуктивности за ${report.dateKey}`,
      `КПД: ${report.completedCount} выполненных задач`,
    ];

    if (report.inboxOpenTaskCount !== undefined) {
      const name = report.inboxProjectName ? ` (${report.inboxProjectName})` : "";
      lines.push(`Inbox${name}: ${report.inboxOpenTaskCount} открытых задач`);
    } else if (report.inboxError) {
      lines.push(`Inbox: ${report.inboxError}`);
    }

    if (!report.hasEnoughHistory) {
      lines.push("Данных недостаточно: локальная история еще не накоплена.");
    }

    if (report.tasks.length > 0) {
      lines.push("", "Выполненные задачи:");
      for (const task of report.tasks) {
        lines.push(`- ${task.title}`);
      }
    }

    if (report.staleness) {
      lines.push("", "Тухлость:");
      if (report.staleness.nextActionStaleTasks.length > 0) {
        lines.push(
          `next_action: ${report.staleness.nextActionStaleTasks.length} залежавшихся задач`,
        );
        for (const task of report.staleness.nextActionStaleTasks.slice(0, 5)) {
          lines.push(`- ${task.daysSinceModified}д без изменений: ${task.title}`);
        }
      }

      if (report.staleness.staleProjects.length > 0) {
        lines.push(
          `Проекты: ${report.staleness.staleProjects.length} без прогресса дольше недели`,
        );
        for (const project of report.staleness.staleProjects.slice(0, 5)) {
          lines.push(
            `- score ${project.staleScore}: ${project.name} (${project.daysWithoutProgress}д)`,
          );
        }
      }

      if (report.staleness.backlogFilterStaleTasks.length > 0) {
        lines.push(
          `беклог всё: ${report.staleness.backlogFilterStaleTasks.length} протухших задач`,
        );
        for (const task of report.staleness.backlogFilterStaleTasks.slice(0, 5)) {
          const project = task.projectName ? ` [${task.projectName}]` : "";
          lines.push(
            `- score ${task.staleScore}: ${task.title}${project} (${task.daysSinceModified}д)`,
          );
        }
      }

      for (const error of report.staleness.errors) {
        lines.push(`- ${error}`);
      }
    }

    return lines.join("\n");
  }
}
