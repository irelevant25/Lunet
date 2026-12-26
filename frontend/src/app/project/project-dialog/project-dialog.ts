import { DatePipe } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { NEW_PROJECT_NAME, ProjectFile } from '../../desk/desk-types';
import { FAULT_MS } from '../../desk/store/desk-store-helpers';
import { DialogDismiss } from '../../shared/dialog-dismiss';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { DeskBackups } from '../desk-backups';

/** What the window is asked to do. */
export type ProjectTask = 'save' | 'load' | 'new';

/** The lists Load shows, one at a time: the recent projects, those of the projects folder, the examples. */
export type LoadTab = 'recent' | 'folder' | 'examples' | 'earlier';

/**
 * The window for saving the project under a name, for choosing a project to load,
 * or for confirming that a new, empty project is wanted. Load has a tab for the projects opened or saved last
 * (wherever they are), one for the projects folder and one for the examples, and on the PC Open file, which
 * shows Windows' Open window there. A project from elsewhere saves back to its own file while its name stays.
 * While it saves or loads it says so; it can be closed meanwhile, and the work goes on.
 */
@Component({
  imports: [DatePipe, DialogDismiss, LampButton],
  selector: 'lm-project-dialog',
  styleUrl: './project-dialog.css',
  templateUrl: './project-dialog.html',
})
export class ProjectDialog {
  protected readonly store = inject(DeskStore);
  private readonly backups = inject(DeskBackups);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly task = signal<ProjectTask>('save');
  /** The folder on the PC where the backend keeps the project files. */
  protected readonly folder = signal('');
  protected readonly projects = signal<ProjectFile[]>([]);
  /** The examples that come with the desk program, in their own tab of Load. */
  protected readonly examples = signal<string[]>([]);
  /** What each example shows, in a line, in the order of the examples (from its notes). */
  protected readonly about = signal<readonly string[]>([]);
  /** The project files opened or saved last, wherever they are. */
  protected readonly recent = signal<ProjectFile[]>([]);
  /** The earlier versions Save kept beside the projects, the newest first. */
  protected readonly earlier = signal<ProjectFile[]>([]);
  /** True when this page can open a file from anywhere on the PC: Windows' Open window, on the PC. */
  protected readonly canOpenFile = signal(false);
  /** The list Load shows. */
  protected readonly tab = signal<LoadTab>('folder');
  /** The name typed in (save). */
  protected readonly name = signal('');
  /** The project picked to load: from which list, and its name (its path for a recent one). */
  protected readonly chosen = signal<{ from: LoadTab; key: string } | null>(null);
  /** True while Windows' Open window is open on the PC. */
  protected readonly opening = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  /** What the window says while it works: a show with a gigabyte of sounds takes a while. */
  protected readonly working = computed(() => (this.busy() ? WORKING[this.task()] : ''));
  /**
   * Counts the times the window was opened. What a Save, a Load or Open file does at its end is for the window it was
   * pressed in: that one may be closed by then, and even opened anew for something else.
   */
  private opened = 0;

  /** Saving a project from outside the projects folder under its own name writes back to its file. */
  protected readonly savesInPlace = computed(() => {
    const project = this.store.project();
    return (
      this.task() === 'save' &&
      project.path !== null &&
      !sameFolder(folderOf(project.path), this.folder()) &&
      this.name().trim() === project.name
    );
  });

  /** Saving under a name that exists in the projects folder replaces that project. */
  protected readonly replaces = computed(
    () => this.task() === 'save' && !this.savesInPlace() && this.exists(this.name().trim()),
  );

  /** Loading or starting anew throws away what was changed and not saved. */
  protected readonly losesChanges = computed(
    () => this.task() !== 'save' && this.store.project().unsaved,
  );

  protected readonly title = computed(() => TITLES[this.task()]);
  /** What the key that confirms says, and its full name for screen readers. */
  protected readonly confirmLabel = computed(() => CONFIRM_LABELS[this.task()]);

  protected readonly canConfirm = computed(() => {
    if (this.busy() || this.opening()) return false;
    if (this.task() === 'new') return true;
    if (this.task() === 'save') return this.name().trim() !== '';

    const chosen = this.chosen();
    if (!chosen) return false;
    if (chosen.from === 'examples') return this.examples().includes(chosen.key);
    if (chosen.from === 'recent')
      return this.recent().some((project) => project.path === chosen.key);
    if (chosen.from === 'earlier')
      return this.earlier().some((project) => project.path === chosen.key);
    return this.exists(chosen.key);
  });

  async open(task: ProjectTask): Promise<void> {
    this.opened++;
    const current = this.store.project();
    this.task.set(task);
    this.error.set('');
    this.busy.set(false);
    // A project that already has a file keeps its name, and so does an imported one, which is
    // called after its show file. A new one waits for a name to be typed.
    const named = current.path !== null || current.name !== NEW_PROJECT_NAME;
    this.name.set(task === 'save' && named ? current.name : '');
    this.chosen.set(null);
    this.opening.set(false);
    this.dialog().nativeElement.showModal();
    if (task === 'new') return; // nothing to choose: only yes or no

    try {
      const list = await this.store.listProjects();
      this.folder.set(list.folder);
      this.projects.set(list.projects);
      this.examples.set(list.examples ?? []);
      this.about.set(list.about ?? []);
      this.recent.set(list.recent ?? []);
      this.earlier.set(list.earlier ?? []);
      this.canOpenFile.set(list.canOpenFile ?? false);
      // the projects opened or saved last first, while there are any
      this.tab.set((list.recent ?? []).length > 0 ? 'recent' : 'folder');
    } catch (error) {
      this.error.set(messageOf(error));
    }
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  // True while the window that was opened as number `opened` is the one that is open.
  private stillOpen(opened: number): boolean {
    return opened === this.opened && this.dialog().nativeElement.open;
  }

  // Why a Save, a Load or Open file did not work: in its window, or at the foot of the page when that is closed.
  private failed(opened: number, title: string, error: unknown): void {
    if (this.stillOpen(opened)) this.error.set(messageOf(error));
    else this.store.tell(`${title}: ${messageOf(error)}`, FAULT_MS);
  }

  protected onNameInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  /** A project of the projects folder picked in Save: its name, to save under. */
  protected pick(name: string): void {
    this.name.set(name);
  }

  /** A project picked in Load, from the list of the tab. */
  protected choose(from: LoadTab, key: string): void {
    this.chosen.set({ from, key });
  }

  protected isChosen(from: LoadTab, key: string): boolean {
    const chosen = this.chosen();
    return chosen?.from === from && chosen.key === key;
  }

  /** The folder of a recent project's file, as it shows under its name. */
  protected readonly folderOf = folderOf;

  /** Shows Windows' Open window on the PC; a file chosen there is loaded, and the window closes. */
  protected async openFile(): Promise<void> {
    const opened = this.opened;
    this.opening.set(true);
    this.error.set('');
    try {
      if ((await this.store.openProjectFile()) && this.stillOpen(opened)) this.close();
    } catch (error) {
      this.failed(opened, TITLES.load, error);
    } finally {
      if (opened === this.opened) this.opening.set(false);
    }
  }

  protected async confirm(event: Event): Promise<void> {
    event.preventDefault(); // the form must not close the window before the backend has answered
    if (!this.canConfirm()) return;

    const opened = this.opened;
    const title = this.title();
    const name = this.name().trim();
    const chosen = this.chosen();
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.task() === 'new') await this.store.newProject();
      else if (this.task() === 'save') {
        await this.store.saveProject(this.savesInPlace() ? null : name);
        // a backup follows by itself, when the backups say so (Settings, Backup)
        void this.backups.afterSave(`Project "${name}" saved`);
      } else if (chosen?.from === 'examples') await this.store.loadExample(chosen.key);
      else if (chosen?.from === 'recent') await this.store.loadRecentProject(chosen.key);
      else if (chosen?.from === 'earlier') await this.store.loadEarlierVersion(chosen.key);
      else if (chosen) await this.store.loadProject(chosen.key);
      if (this.stillOpen(opened)) this.close();
    } catch (error) {
      this.failed(opened, title, error);
    } finally {
      if (opened === this.opened) this.busy.set(false);
    }
  }

  /** Windows does not tell "Show" from "show", so neither does this check. */
  private exists(name: string): boolean {
    const wanted = name.toLowerCase();
    return this.projects().some((project) => project.name.toLowerCase() === wanted);
  }
}

const TITLES: Record<ProjectTask, string> = {
  save: 'Save project',
  load: 'Load project',
  new: 'New project',
};

/** What the window says while it works; a new project is there at once. */
const WORKING: Record<ProjectTask, string> = { save: 'Saving…', load: 'Loading…', new: '' };

const CONFIRM_LABELS: Record<ProjectTask, { key: string; name: string }> = {
  save: { key: 'Save', name: 'Save project' },
  load: { key: 'Load', name: 'Load project' },
  new: { key: 'New', name: 'Start a new project' },
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The folder of a file's path, as the PC writes it: "C:\Shows" of "C:\Shows\Hamlet.json". */
function folderOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));
}

/** Windows does not tell "Shows" from "shows" in a folder either. */
function sameFolder(a: string, b: string): boolean {
  return a.replace(/[\\/]+$/, '').toLowerCase() === b.replace(/[\\/]+$/, '').toLowerCase();
}
