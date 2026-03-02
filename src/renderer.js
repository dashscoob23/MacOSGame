import './styles.css';

const STORAGE_KEY = 'forge_sessions_state_v2';
const DAY_MS = 24 * 60 * 60 * 1000;
const VIEWS = [
  { id: 'today', label: 'Today' },
  { id: 'planner', label: 'Planner' },
  { id: 'habits', label: 'Habits' },
  { id: 'tracks', label: 'Tracks' },
  { id: 'projects', label: 'Projects' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'review', label: 'Review' },
  { id: 'vault', label: 'Vault' }
];

const defaultTracks = [
  { id: 'track-spanish', name: 'Spanish', weeklyTargetMinutes: 240, color: '#0f766e' },
  { id: 'track-programming', name: 'Programming', weeklyTargetMinutes: 360, color: '#1d4ed8' },
  { id: 'track-interview', name: 'Interview Prep', weeklyTargetMinutes: 300, color: '#9a3412' },
  { id: 'track-arduino', name: 'Arduino/RPi Projects', weeklyTargetMinutes: 240, color: '#4338ca' }
];

const defaultHabits = [
  { id: 'habit-spanish', trackId: 'track-spanish', name: 'Spanish speaking practice', type: 'duration', target: 30, cadence: 'daily' },
  { id: 'habit-code', trackId: 'track-programming', name: 'Deep coding block', type: 'duration', target: 60, cadence: 'daily' },
  { id: 'habit-interview', trackId: 'track-interview', name: 'Interview problems', type: 'count', target: 2, cadence: 'daily' },
  { id: 'habit-robotics', trackId: 'track-arduino', name: 'Hands-on hardware progress', type: 'binary', target: 1, cadence: 'daily' }
];

const defaultMilestones = [
  { id: uid('m'), trackId: 'track-spanish', title: 'Complete A1 grammar map', status: 'in_progress' },
  { id: uid('m'), trackId: 'track-interview', title: 'Solve first 50 interview problems', status: 'planned' },
  { id: uid('m'), trackId: 'track-arduino', title: 'Rover MVP movement test', status: 'planned' }
];

const defaultProjects = [
  {
    id: uid('p'),
    name: 'Rover Prototype',
    type: 'Rover',
    status: 'active',
    notes: 'Build chassis + motor driver baseline.',
    experiments: []
  }
];

const defaultState = {
  tracks: defaultTracks,
  habits: defaultHabits,
  milestones: defaultMilestones,
  projects: defaultProjects,
  sessions: [],
  habitLogs: [],
  learningCards: [],
  distractions: [],
  activeSession: null,
  ui: {
    currentView: 'today',
    plannerMinutes: 50,
    sessionDraft: {
      trackId: 'track-programming',
      task: '',
      intent: '',
      focusMinutes: 50,
      breakMinutes: 10,
      difficulty: 3,
      focusGuard: true
    }
  }
};

let state = loadState();
const root = document.querySelector('#app');
let timer = null;

render();
startTicker();

document.addEventListener('click', onClick);
document.addEventListener('submit', onSubmit);
document.addEventListener('input', onInput);

function render() {
  root.innerHTML = `
    <main class="app">
      <aside class="sidebar">
        <h1>Forge</h1>
        <p class="muted small">Session-first growth system</p>
        <nav class="nav">${VIEWS.map((item) => navButton(item)).join('')}</nav>
        ${state.activeSession?.focusGuard ? '<div class="focus-lock">Focus Lock ON</div>' : ''}
      </aside>
      <section class="content">
        ${viewHeader()}
        <div id="view-root">${renderCurrentView()}</div>
      </section>
    </main>
  `;
  refreshTimerUI();
}

function navButton(item) {
  const active = state.ui.currentView === item.id ? 'active' : '';
  return `<button class="nav-btn ${active}" data-action="change-view" data-view="${item.id}" type="button">${item.label}</button>`;
}

function viewHeader() {
  const { platform, versions } = window.appInfo;
  const dueCards = getDueCards().length;
  const momentum = getMomentumAlerts().length;
  return `
    <header class="header">
      <div>
        <p class="small muted">${new Date().toLocaleDateString()}</p>
        <h2>${VIEWS.find((v) => v.id === state.ui.currentView)?.label || 'Today'}</h2>
      </div>
      <div class="header-stats">
        <span class="chip">Due Cards: ${dueCards}</span>
        <span class="chip">Momentum Alerts: ${momentum}</span>
        <span class="chip">${platform} / Electron ${versions.electron}</span>
      </div>
    </header>
  `;
}

function renderCurrentView() {
  if (state.ui.currentView === 'today') return renderTodayView();
  if (state.ui.currentView === 'planner') return renderPlannerView();
  if (state.ui.currentView === 'habits') return renderHabitsView();
  if (state.ui.currentView === 'tracks') return renderTracksView();
  if (state.ui.currentView === 'projects') return renderProjectsView();
  if (state.ui.currentView === 'sessions') return renderSessionsView();
  if (state.ui.currentView === 'review') return renderReviewView();
  return renderVaultView();
}

function renderTodayView() {
  const draft = state.ui.sessionDraft;
  const adaptive = getAdaptiveSuggestion(draft.trackId);
  const todayMinutes = getTodayCompletedSessions().reduce((a, s) => a + s.durationMinutes, 0);
  const todayDone = getTodayCompletedSessions().length;
  const momentum = getMomentumAlerts();

  return `
    <section class="panel stack">
      <div class="kpis">
        ${metric('Focus Minutes', String(todayMinutes))}
        ${metric('Sessions Done', String(todayDone))}
        ${metric('Habit Check-ins', String(getTodayHabitLogs().length))}
        ${metric('Open Milestones', String(state.milestones.filter((m) => m.status !== 'done').length))}
      </div>

      ${momentum.length ? `
        <div class="alert stack">
          <strong>Momentum alerts</strong>
          ${momentum
            .map(
              (item) => `<div class="row between"><span>${item.trackName}: no session in ${item.daysAway} days</span><button class="btn subtle" data-action="start-minimum-session" data-track-id="${item.trackId}" type="button">Start 10m reset</button></div>`
            )
            .join('')}
        </div>
      ` : ''}

      <form id="session-form" class="stack">
        <div class="row">
          <label>Track
            <select name="trackId">${trackOptions(draft.trackId)}</select>
          </label>
          <label>Difficulty
            <input name="difficulty" type="number" min="1" max="5" value="${draft.difficulty}" required />
          </label>
          <label>Focus (min)
            <input name="focusMinutes" type="number" min="10" max="180" value="${draft.focusMinutes}" required />
          </label>
          <label>Break (min)
            <input name="breakMinutes" type="number" min="0" max="60" value="${draft.breakMinutes}" required />
          </label>
        </div>

        <label>Task
          <input name="task" value="${escapeHtml(draft.task)}" placeholder="What exactly will you do?" required />
        </label>
        <label>Planned outcome
          <input name="intent" value="${escapeHtml(draft.intent)}" placeholder="What should be done by end of session?" required />
        </label>
        <label class="inline-check">
          <input name="focusGuard" type="checkbox" ${draft.focusGuard ? 'checked' : ''} />
          Enable focus lock (navigation requires override reason during session)
        </label>

        ${adaptive ? `<p class="hint">Adaptive suggestion: ${adaptive}</p>` : ''}
        <button class="btn" type="submit" ${state.activeSession ? 'disabled' : ''}>Start Session</button>
      </form>

      <section class="timer panel-soft">
        <h3>Active Session</h3>
        ${renderActiveSessionBlock()}
      </section>

      ${renderPendingLogForm()}
    </section>
  `;
}

function renderActiveSessionBlock() {
  if (!state.activeSession) return '<p class="muted">No active session.</p>';
  const s = state.activeSession;
  return `
    <div class="stack">
      <p><strong>${getTrackName(s.trackId)}</strong> - ${escapeHtml(s.task)}</p>
      <p class="muted">${s.phase.toUpperCase()} phase | ${escapeHtml(s.intent)}</p>
      <p id="active-clock" class="clock">00:00</p>
      <div class="row">
        <button class="btn subtle" data-action="pause-session" type="button" ${s.isPaused ? 'disabled' : ''}>Pause</button>
        <button class="btn subtle" data-action="resume-session" type="button" ${s.isPaused ? '' : 'disabled'}>Resume</button>
        <button class="btn" data-action="complete-session" type="button">Complete</button>
        <button class="btn danger" data-action="cancel-session" type="button">Cancel</button>
      </div>
    </div>
  `;
}

function renderPendingLogForm() {
  const pending = state.sessions.find((s) => s.pendingLog);
  if (!pending) return '';
  return `
    <form id="session-log-form" class="stack panel-soft">
      <h3>Log Last Session</h3>
      <p class="muted">${getTrackName(pending.trackId)} - ${escapeHtml(pending.task)}</p>
      <label>Outcome
        <input name="outcome" required placeholder="What did you complete?" />
      </label>
      <label>Blockers
        <input name="blockers" placeholder="What caused friction?" />
      </label>
      <div class="row">
        <label>Energy
          <input name="energy" type="number" min="1" max="5" value="3" required />
        </label>
        <label>Confidence
          <input name="confidence" type="number" min="1" max="5" value="3" required />
        </label>
      </div>
      <label>Key learning (optional card)
        <input name="learning" placeholder="One durable insight from this session" />
      </label>
      <button class="btn" type="submit">Save Log</button>
    </form>
  `;
}

function renderPlannerView() {
  const suggestion = buildSmartPlan(state.ui.plannerMinutes);
  return `
    <section class="panel stack">
      <p class="muted">Planner recommends your next best session based on overdue habits, momentum risk, and weekly target gaps.</p>
      <label>Available minutes
        <input id="planner-minutes" data-action="planner-minutes" type="number" min="10" max="180" value="${state.ui.plannerMinutes}" />
      </label>

      <article class="panel-soft stack">
        <h3>${suggestion.title}</h3>
        <p>${suggestion.reason}</p>
        <p class="muted">Track: ${getTrackName(suggestion.trackId)} | Difficulty: ${suggestion.difficulty} | Focus: ${suggestion.focusMinutes}m</p>
        <button class="btn" data-action="apply-plan" data-track-id="${suggestion.trackId}" data-task="${escapeAttr(suggestion.task)}" data-intent="${escapeAttr(suggestion.intent)}" data-focus="${suggestion.focusMinutes}" data-break="${suggestion.breakMinutes}" data-difficulty="${suggestion.difficulty}" type="button">Use In Timer</button>
      </article>
    </section>
  `;
}

function renderHabitsView() {
  const today = startOfDay(Date.now());
  return `
    <section class="panel stack">
      ${state.habits
        .map((habit) => {
          const value = state.habitLogs
            .filter((log) => log.habitId === habit.id && log.date === today)
            .reduce((sum, log) => sum + log.value, 0);
          const done = value >= habit.target;
          return `
            <article class="item row between">
              <div>
                <p><strong>${habit.name}</strong></p>
                <p class="muted">${getTrackName(habit.trackId)} | ${habit.cadence} | Target ${habit.target} (${habit.type}) | Today ${value}</p>
              </div>
              <button class="btn ${done ? 'ok' : 'subtle'}" data-action="log-habit" data-id="${habit.id}" type="button">${done ? 'Logged' : 'Check In'}</button>
            </article>
          `;
        })
        .join('')}
    </section>
  `;
}

function renderTracksView() {
  const weekStart = startOfWeek(Date.now());
  return `
    <section class="panel stack">
      ${state.tracks
        .map((track) => {
          const minutes = state.sessions
            .filter((s) => s.status === 'completed' && s.trackId === track.id && s.startedAt >= weekStart)
            .reduce((sum, s) => sum + s.durationMinutes, 0);
          const milestones = state.milestones.filter((m) => m.trackId === track.id);
          return `
            <article class="item stack">
              <div class="row between">
                <h3>${track.name}</h3>
                <span class="chip">${minutes}/${track.weeklyTargetMinutes} mins</span>
              </div>
              <ul class="list">
                ${milestones
                  .map(
                    (m) => `<li><button class="link" data-action="toggle-milestone" data-id="${m.id}" type="button">${m.status === 'done' ? '✓' : '○'} ${escapeHtml(m.title)}</button></li>`
                  )
                  .join('')}
              </ul>
            </article>
          `;
        })
        .join('')}

      <form id="milestone-form" class="panel-soft stack">
        <h3>Add Milestone</h3>
        <label>Track
          <select name="trackId">${trackOptions()}</select>
        </label>
        <label>Milestone
          <input name="title" required placeholder="Example: Build rover steering control" />
        </label>
        <button class="btn" type="submit">Add Milestone</button>
      </form>
    </section>
  `;
}

function renderProjectsView() {
  return `
    <section class="panel stack">
      ${state.projects
        .map(
          (project) => `
          <article class="item stack">
            <div class="row between">
              <h3>${escapeHtml(project.name)}</h3>
              <button class="btn subtle" data-action="cycle-project-status" data-id="${project.id}" type="button">${project.status}</button>
            </div>
            <p class="muted">${escapeHtml(project.type)} | ${escapeHtml(project.notes || 'No notes')}</p>
            <form id="experiment-form-${project.id}" class="stack mini-form">
              <label>Experiment title <input name="title" required /></label>
              <label>Hypothesis <input name="hypothesis" required /></label>
              <label>Result <input name="result" required /></label>
              <label>Next step <input name="nextStep" required /></label>
              <button class="btn subtle" type="submit">Add Experiment</button>
            </form>
            <ul class="list">
              ${project.experiments
                .slice(0, 5)
                .map((e) => `<li><strong>${escapeHtml(e.title)}</strong> - <span class="muted">${escapeHtml(e.result)}</span></li>`)
                .join('')}
            </ul>
          </article>
        `
        )
        .join('')}

      <form id="project-form" class="panel-soft stack">
        <h3>Add Project</h3>
        <label>Name <input name="name" required /></label>
        <label>Type <input name="type" required placeholder="Robot Arm / Rover" /></label>
        <label>Notes <input name="notes" /></label>
        <button class="btn" type="submit">Create Project</button>
      </form>
    </section>
  `;
}

function renderSessionsView() {
  return `
    <section class="panel stack">
      ${state.sessions.length
        ? state.sessions
            .slice(0, 20)
            .map(
              (session) => `
              <article class="item stack">
                <div class="row between">
                  <strong>${new Date(session.startedAt).toLocaleString()}</strong>
                  <span class="chip">${session.status}</span>
                </div>
                <p>${getTrackName(session.trackId)} - ${escapeHtml(session.task)} (${session.durationMinutes}m)</p>
                <p class="muted">Intent: ${escapeHtml(session.intent)}</p>
                ${session.outcome ? `<p class="muted">Outcome: ${escapeHtml(session.outcome)}</p>` : ''}
                ${session.status === 'completed' ? `<button class="btn subtle" data-action="create-card-from-session" data-id="${session.id}" type="button">Create Learning Card</button>` : ''}
              </article>
            `
            )
            .join('')
        : '<p class="muted">No sessions logged yet.</p>'}
    </section>
  `;
}

function renderReviewView() {
  const weekStart = startOfWeek(Date.now());
  const weekSessions = state.sessions.filter((s) => s.status === 'completed' && s.startedAt >= weekStart);
  const completionRate = state.sessions.length ? Math.round((state.sessions.filter((s) => s.status === 'completed').length / state.sessions.length) * 100) : 0;
  const avgConfidence = avg(weekSessions.map((s) => s.confidence).filter(Boolean));
  const lowConfidence = weekSessions.filter((s) => (s.confidence || 3) <= 2).length;

  return `
    <section class="panel stack">
      <div class="kpis">
        ${metric('Weekly Minutes', String(weekSessions.reduce((sum, s) => sum + s.durationMinutes, 0)))}
        ${metric('Weekly Sessions', String(weekSessions.length))}
        ${metric('Completion Rate', `${completionRate}%`)}
        ${metric('Avg Confidence', avgConfidence ? avgConfidence.toFixed(1) : '-')}
        ${metric('Distraction Overrides', String(state.distractions.filter((d) => d.timestamp >= weekStart).length))}
      </div>

      <article class="panel-soft stack">
        <h3>Insights</h3>
        <ul class="list">
          <li>Top track: ${getTopTrack(weekSessions) || 'None yet'}</li>
          <li>${lowConfidence >= 3 ? 'Adaptive alert: confidence dipped repeatedly. Plan smaller scoped sessions this week.' : 'Confidence trend looks stable.'}</li>
          <li>${completionRate < 70 ? 'Completion rate is low. Reduce session duration or tighten task scope.' : 'Completion rate is healthy. Consider increasing one target slightly.'}</li>
        </ul>
      </article>
    </section>
  `;
}

function renderVaultView() {
  const due = getDueCards();
  return `
    <section class="panel stack">
      <form id="card-form" class="panel-soft stack">
        <h3>Add Learning Card</h3>
        <label>Track
          <select name="trackId">${trackOptions()}</select>
        </label>
        <label>Prompt
          <input name="prompt" required placeholder="What should you recall?" />
        </label>
        <label>Answer
          <input name="answer" required placeholder="Key concept or explanation" />
        </label>
        <label>Tags
          <input name="tags" placeholder="spanish, grammar, interview" />
        </label>
        <button class="btn" type="submit">Add Card</button>
      </form>

      <article class="panel-soft stack">
        <h3>Due For Review (${due.length})</h3>
        ${due.length
          ? due
              .map(
                (card) => `
                <div class="item stack">
                  <p><strong>${escapeHtml(card.prompt)}</strong> <span class="muted">(${getTrackName(card.trackId)})</span></p>
                  <p>${escapeHtml(card.answer)}</p>
                  <div class="row">
                    <button class="btn subtle" data-action="review-card" data-id="${card.id}" data-grade="again" type="button">Again</button>
                    <button class="btn subtle" data-action="review-card" data-id="${card.id}" data-grade="good" type="button">Good</button>
                    <button class="btn subtle" data-action="review-card" data-id="${card.id}" data-grade="easy" type="button">Easy</button>
                  </div>
                </div>
              `
              )
              .join('')
          : '<p class="muted">No cards due now.</p>'}
      </article>

      <article class="panel-soft stack">
        <h3>All Cards</h3>
        <ul class="list">
          ${state.learningCards
            .slice(0, 30)
            .map((card) => `<li>${escapeHtml(card.prompt)} <span class="muted">next: ${new Date(card.nextReviewAt).toLocaleDateString()}</span></li>`)
            .join('')}
        </ul>
      </article>
    </section>
  `;
}

function onClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;

  if (action === 'change-view') {
    const view = button.dataset.view;
    if (!view) return;
    if (shouldBlockNavigation(view)) {
      const reason = prompt('Focus lock is enabled. Enter override reason to navigate:');
      if (!reason || !reason.trim()) return;
      state.distractions.unshift({
        id: uid('d'),
        sessionId: state.activeSession.id,
        from: state.ui.currentView,
        to: view,
        reason: reason.trim(),
        timestamp: Date.now()
      });
    }
    state.ui.currentView = view;
    persist();
    render();
    return;
  }

  if (action === 'pause-session' && state.activeSession && !state.activeSession.isPaused) {
    state.activeSession.isPaused = true;
    state.activeSession.remainingMs = Math.max(0, state.activeSession.phaseEndsAt - Date.now());
    persist();
    render();
    return;
  }

  if (action === 'resume-session' && state.activeSession && state.activeSession.isPaused) {
    state.activeSession.isPaused = false;
    state.activeSession.phaseEndsAt = Date.now() + (state.activeSession.remainingMs || 0);
    delete state.activeSession.remainingMs;
    persist();
    render();
    return;
  }

  if (action === 'complete-session' && state.activeSession) {
    completeSession('completed');
    return;
  }

  if (action === 'cancel-session' && state.activeSession) {
    completeSession('cancelled');
    return;
  }

  if (action === 'start-minimum-session') {
    if (state.activeSession) return;
    const trackId = button.dataset.trackId;
    startSession({
      trackId,
      task: 'Minimum viable momentum reset',
      intent: 'Restore streak with one focused micro-session',
      focusMinutes: 10,
      breakMinutes: 0,
      difficulty: 1,
      focusGuard: true
    });
    return;
  }

  if (action === 'apply-plan') {
    state.ui.sessionDraft = {
      trackId: button.dataset.trackId,
      task: button.dataset.task || '',
      intent: button.dataset.intent || '',
      focusMinutes: Number(button.dataset.focus) || 50,
      breakMinutes: Number(button.dataset.break) || 10,
      difficulty: Number(button.dataset.difficulty) || 3,
      focusGuard: true
    };
    state.ui.currentView = 'today';
    persist();
    render();
    return;
  }

  if (action === 'log-habit') {
    const habit = state.habits.find((h) => h.id === button.dataset.id);
    if (!habit) return;
    const value =
      habit.type === 'binary'
        ? 1
        : Number(prompt(`Log value for ${habit.name} (target ${habit.target})`, String(habit.target)) || 0);
    if (!Number.isFinite(value) || value <= 0) return;
    state.habitLogs.unshift({ id: uid('h'), habitId: habit.id, value, date: startOfDay(Date.now()) });
    persist();
    render();
    return;
  }

  if (action === 'toggle-milestone') {
    const milestone = state.milestones.find((m) => m.id === button.dataset.id);
    if (!milestone) return;
    milestone.status = milestone.status === 'done' ? 'in_progress' : 'done';
    persist();
    render();
    return;
  }

  if (action === 'cycle-project-status') {
    const project = state.projects.find((p) => p.id === button.dataset.id);
    if (!project) return;
    const statuses = ['active', 'paused', 'done'];
    const next = (statuses.indexOf(project.status) + 1) % statuses.length;
    project.status = statuses[next];
    persist();
    render();
    return;
  }

  if (action === 'create-card-from-session') {
    const session = state.sessions.find((s) => s.id === button.dataset.id);
    if (!session || session.status !== 'completed') return;
    state.learningCards.unshift({
      id: uid('c'),
      trackId: session.trackId,
      prompt: `Key lesson from: ${session.task}`,
      answer: session.outcome || session.intent,
      tags: [],
      intervalDays: 1,
      nextReviewAt: Date.now(),
      createdAt: Date.now(),
      lastReviewedAt: null
    });
    persist();
    render();
    return;
  }

  if (action === 'review-card') {
    const card = state.learningCards.find((c) => c.id === button.dataset.id);
    if (!card) return;
    const grade = button.dataset.grade;
    if (grade === 'again') card.intervalDays = 1;
    if (grade === 'good') card.intervalDays = Math.max(2, Math.round((card.intervalDays || 1) * 1.8));
    if (grade === 'easy') card.intervalDays = Math.max(4, Math.round((card.intervalDays || 1) * 2.6));
    card.lastReviewedAt = Date.now();
    card.nextReviewAt = Date.now() + card.intervalDays * DAY_MS;
    persist();
    render();
  }
}

function onSubmit(event) {
  const id = event.target.id;
  if (!id) return;
  event.preventDefault();

  if (id === 'session-form') {
    if (state.activeSession) return;
    const fd = new FormData(event.target);
    startSession({
      trackId: String(fd.get('trackId')),
      task: String(fd.get('task')).trim(),
      intent: String(fd.get('intent')).trim(),
      focusMinutes: Number(fd.get('focusMinutes')),
      breakMinutes: Number(fd.get('breakMinutes')),
      difficulty: Number(fd.get('difficulty')),
      focusGuard: fd.get('focusGuard') === 'on'
    });
    return;
  }

  if (id === 'session-log-form') {
    const pending = state.sessions.find((s) => s.pendingLog);
    if (!pending) return;
    const fd = new FormData(event.target);
    pending.outcome = String(fd.get('outcome')).trim();
    pending.blockers = String(fd.get('blockers')).trim();
    pending.energy = Number(fd.get('energy'));
    pending.confidence = Number(fd.get('confidence'));
    pending.pendingLog = false;

    const learning = String(fd.get('learning')).trim();
    if (learning) {
      state.learningCards.unshift({
        id: uid('c'),
        trackId: pending.trackId,
        prompt: `Recall: ${pending.task}`,
        answer: learning,
        tags: [],
        intervalDays: 1,
        nextReviewAt: Date.now(),
        createdAt: Date.now(),
        lastReviewedAt: null
      });
    }

    persist();
    render();
    return;
  }

  if (id === 'milestone-form') {
    const fd = new FormData(event.target);
    state.milestones.unshift({
      id: uid('m'),
      trackId: String(fd.get('trackId')),
      title: String(fd.get('title')).trim(),
      status: 'planned'
    });
    persist();
    render();
    return;
  }

  if (id === 'project-form') {
    const fd = new FormData(event.target);
    state.projects.unshift({
      id: uid('p'),
      name: String(fd.get('name')).trim(),
      type: String(fd.get('type')).trim(),
      status: 'active',
      notes: String(fd.get('notes')).trim(),
      experiments: []
    });
    persist();
    render();
    return;
  }

  if (id.startsWith('experiment-form-')) {
    const projectId = id.replace('experiment-form-', '');
    const project = state.projects.find((p) => p.id === projectId);
    if (!project) return;
    const fd = new FormData(event.target);
    project.experiments.unshift({
      id: uid('e'),
      title: String(fd.get('title')).trim(),
      hypothesis: String(fd.get('hypothesis')).trim(),
      result: String(fd.get('result')).trim(),
      nextStep: String(fd.get('nextStep')).trim(),
      createdAt: Date.now()
    });
    persist();
    render();
    return;
  }

  if (id === 'card-form') {
    const fd = new FormData(event.target);
    state.learningCards.unshift({
      id: uid('c'),
      trackId: String(fd.get('trackId')),
      prompt: String(fd.get('prompt')).trim(),
      answer: String(fd.get('answer')).trim(),
      tags: String(fd.get('tags')).split(',').map((x) => x.trim()).filter(Boolean),
      intervalDays: 1,
      nextReviewAt: Date.now(),
      createdAt: Date.now(),
      lastReviewedAt: null
    });
    persist();
    render();
  }
}

function onInput(event) {
  const target = event.target;
  if (!target) return;

  if (target.closest('#session-form')) {
    const form = target.closest('#session-form');
    const fd = new FormData(form);
    state.ui.sessionDraft = {
      trackId: String(fd.get('trackId')),
      task: String(fd.get('task')),
      intent: String(fd.get('intent')),
      focusMinutes: Number(fd.get('focusMinutes')) || 50,
      breakMinutes: Number(fd.get('breakMinutes')) || 10,
      difficulty: Number(fd.get('difficulty')) || 3,
      focusGuard: fd.get('focusGuard') === 'on'
    };
    persist();
    if (target.name === 'trackId') render();
    return;
  }

  if (target.dataset.action === 'planner-minutes') {
    const value = Math.max(10, Math.min(180, Number(target.value) || 50));
    state.ui.plannerMinutes = value;
    persist();
    render();
  }
}

function startTicker() {
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (!state.activeSession || state.activeSession.isPaused) {
      refreshTimerUI();
      return;
    }

    const remaining = state.activeSession.phaseEndsAt - Date.now();
    if (remaining <= 0) {
      if (state.activeSession.phase === 'focus' && state.activeSession.breakMinutes > 0) {
        state.activeSession.phase = 'break';
        state.activeSession.phaseEndsAt = Date.now() + state.activeSession.breakMinutes * 60 * 1000;
        persist();
      } else {
        completeSession('completed');
      }
      render();
      return;
    }

    refreshTimerUI();
  }, 1000);
}

function refreshTimerUI() {
  const clock = document.querySelector('#active-clock');
  if (!clock || !state.activeSession) return;
  const remaining = state.activeSession.isPaused
    ? state.activeSession.remainingMs || 0
    : Math.max(0, state.activeSession.phaseEndsAt - Date.now());
  clock.textContent = formatMs(remaining);
}

function startSession(sessionInput) {
  const adaptive = getAdaptiveSuggestion(sessionInput.trackId);
  let focusMinutes = sessionInput.focusMinutes;
  let difficulty = sessionInput.difficulty;

  if (adaptive && sessionInput.difficulty >= 3 && sessionInput.focusMinutes >= 35) {
    focusMinutes = Math.min(sessionInput.focusMinutes, 25);
    difficulty = Math.min(sessionInput.difficulty, 2);
  }

  state.activeSession = {
    id: uid('s'),
    trackId: sessionInput.trackId,
    task: sessionInput.task,
    intent: sessionInput.intent,
    focusMinutes,
    breakMinutes: sessionInput.breakMinutes,
    difficulty,
    focusGuard: Boolean(sessionInput.focusGuard),
    startedAt: Date.now(),
    phase: 'focus',
    phaseEndsAt: Date.now() + focusMinutes * 60 * 1000,
    isPaused: false
  };
  state.ui.currentView = 'today';
  persist();
  render();
}

function completeSession(status) {
  if (!state.activeSession) return;
  const active = state.activeSession;
  const now = Date.now();
  const durationMinutes = Math.max(1, Math.round((now - active.startedAt) / (60 * 1000)));

  state.sessions.unshift({
    id: active.id,
    trackId: active.trackId,
    task: active.task,
    intent: active.intent,
    difficulty: active.difficulty,
    startedAt: active.startedAt,
    finishedAt: now,
    durationMinutes,
    status,
    pendingLog: status === 'completed'
  });

  state.activeSession = null;
  persist();
  render();
}

function buildSmartPlan(availableMinutes) {
  const momentum = getMomentumAlerts()[0];
  if (momentum) {
    return {
      title: 'Momentum Recovery Session',
      reason: `${momentum.trackName} is at risk. A short reset today prevents stall.`,
      trackId: momentum.trackId,
      task: 'Minimum viable progress reset',
      intent: 'Complete one small, tangible step',
      focusMinutes: Math.min(availableMinutes, 25),
      breakMinutes: 5,
      difficulty: 1
    };
  }

  const overdueHabit = getOverdueHabits()[0];
  if (overdueHabit) {
    return {
      title: 'Overdue Habit Session',
      reason: `${overdueHabit.name} is behind for today.`,
      trackId: overdueHabit.trackId,
      task: overdueHabit.name,
      intent: `Meet today's target (${overdueHabit.target})`,
      focusMinutes: Math.min(availableMinutes, 50),
      breakMinutes: 10,
      difficulty: 2
    };
  }

  const weak = getWeakestTrack();
  return {
    title: 'Target Gap Session',
    reason: `${weak.name} is furthest from weekly target.`,
    trackId: weak.id,
    task: recommendedTaskForTrack(weak.id),
    intent: 'Advance the next milestone by one concrete step',
    focusMinutes: Math.min(availableMinutes, 50),
    breakMinutes: 10,
    difficulty: getAdaptiveSuggestion(weak.id) ? 2 : 3
  };
}

function getAdaptiveSuggestion(trackId) {
  const recent = state.sessions
    .filter((s) => s.trackId === trackId && s.status === 'completed' && Number.isFinite(s.confidence))
    .slice(0, 3);
  if (recent.length < 3) return '';
  const lowCount = recent.filter((s) => s.confidence <= 2).length;
  const mean = avg(recent.map((s) => s.confidence));
  if (lowCount >= 2 || mean <= 2.2) {
    return 'Recent confidence is low for this track. Prefer a 25-minute focused scope at difficulty 1-2.';
  }
  return '';
}

function shouldBlockNavigation(nextView) {
  return Boolean(state.activeSession && state.activeSession.focusGuard && nextView !== 'today');
}

function getMomentumAlerts() {
  const now = Date.now();
  return state.tracks
    .map((track) => {
      const latest = state.sessions.find((s) => s.trackId === track.id && s.status === 'completed');
      if (!latest) {
        return { trackId: track.id, trackName: track.name, daysAway: 99 };
      }
      const daysAway = Math.floor((now - latest.startedAt) / DAY_MS);
      return { trackId: track.id, trackName: track.name, daysAway };
    })
    .filter((entry) => entry.daysAway >= 2)
    .sort((a, b) => b.daysAway - a.daysAway);
}

function getOverdueHabits() {
  const today = startOfDay(Date.now());
  return state.habits
    .map((habit) => {
      const value = state.habitLogs
        .filter((log) => log.habitId === habit.id && log.date === today)
        .reduce((sum, log) => sum + log.value, 0);
      return { ...habit, value };
    })
    .filter((habit) => habit.value < habit.target)
    .sort((a, b) => (a.value / a.target) - (b.value / b.target));
}

function getWeakestTrack() {
  const weekStart = startOfWeek(Date.now());
  const withRatios = state.tracks.map((track) => {
    const minutes = state.sessions
      .filter((s) => s.status === 'completed' && s.trackId === track.id && s.startedAt >= weekStart)
      .reduce((sum, s) => sum + s.durationMinutes, 0);
    const ratio = minutes / track.weeklyTargetMinutes;
    return { ...track, ratio };
  });
  withRatios.sort((a, b) => a.ratio - b.ratio);
  return withRatios[0] || state.tracks[0];
}

function recommendedTaskForTrack(trackId) {
  if (trackId === 'track-spanish') return 'Vocabulary + speaking drill';
  if (trackId === 'track-programming') return 'Build one focused module or refactor';
  if (trackId === 'track-interview') return 'Solve one medium problem + explain tradeoffs';
  return 'Run one hardware experiment and capture results';
}

function getDueCards() {
  const now = Date.now();
  return state.learningCards.filter((card) => (card.nextReviewAt || 0) <= now);
}

function getTodayCompletedSessions() {
  const today = startOfDay(Date.now());
  return state.sessions.filter((s) => s.status === 'completed' && startOfDay(s.startedAt) === today);
}

function getTodayHabitLogs() {
  const today = startOfDay(Date.now());
  return state.habitLogs.filter((h) => h.date === today);
}

function getTopTrack(sessions) {
  const bucket = new Map();
  sessions.forEach((s) => bucket.set(s.trackId, (bucket.get(s.trackId) || 0) + s.durationMinutes));
  const sorted = [...bucket.entries()].sort((a, b) => b[1] - a[1]);
  return sorted[0] ? getTrackName(sorted[0][0]) : '';
}

function trackOptions(selectedId = '') {
  return state.tracks
    .map((track) => `<option value="${track.id}" ${selectedId === track.id ? 'selected' : ''}>${track.name}</option>`)
    .join('');
}

function getTrackName(trackId) {
  return state.tracks.find((t) => t.id === trackId)?.name || 'Unknown';
}

function metric(label, value) {
  return `<div class="metric"><p class="small muted">${label}</p><p><strong>${value}</strong></p></div>`;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(defaultState);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(defaultState),
      ...parsed,
      tracks: parsed.tracks?.length ? parsed.tracks : structuredClone(defaultTracks),
      habits: parsed.habits?.length ? parsed.habits : structuredClone(defaultHabits),
      milestones: parsed.milestones?.length ? parsed.milestones : structuredClone(defaultMilestones),
      projects: parsed.projects?.length ? parsed.projects : structuredClone(defaultProjects),
      sessions: parsed.sessions || [],
      habitLogs: parsed.habitLogs || [],
      learningCards: parsed.learningCards || [],
      distractions: parsed.distractions || [],
      activeSession: parsed.activeSession || null,
      ui: {
        ...structuredClone(defaultState.ui),
        ...(parsed.ui || {}),
        sessionDraft: {
          ...structuredClone(defaultState.ui.sessionDraft),
          ...((parsed.ui && parsed.ui.sessionDraft) || {})
        }
      }
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatMs(ms) {
  const total = Math.floor(ms / 1000);
  const min = String(Math.floor(total / 60)).padStart(2, '0');
  const sec = String(total % 60).padStart(2, '0');
  return `${min}:${sec}`;
}

function startOfDay(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function startOfWeek(ts) {
  const d = new Date(ts);
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function avg(values) {
  if (!values.length) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(text) {
  return escapeHtml(text).replace(/`/g, '&#096;');
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}-${Date.now().toString(36)}`;
}
