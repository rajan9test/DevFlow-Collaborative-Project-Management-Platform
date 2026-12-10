export default function ProjectStats({ stats }) {
  const cards = [
    { label: 'Total tasks', value: stats.total, detail: 'in this project', icon: '▤', tone: 'violet' },
    { label: 'Completed', value: stats.completed, detail: 'tasks finished', icon: '✓', tone: 'green' },
    { label: 'In progress', value: stats.inProgress, detail: 'being worked on', icon: '◷', tone: 'blue' }
  ];

  return (
    <section className="overview-stats" aria-label="Project summary">
      {cards.map((card) => (
        <article className="stat-card" key={card.label}>
          <span className={`stat-icon stat-icon-${card.tone}`} aria-hidden="true">{card.icon}</span>
          <div>
            <p>{card.label}</p>
            <strong>{card.value}</strong>
            <span>{card.detail}</span>
          </div>
        </article>
      ))}
      <article className="stat-card progress-stat">
        <div className="stat-progress-heading"><p>Overall progress</p><strong>{stats.progress}%</strong></div>
        <div className="main-progress" role="progressbar" aria-label="Overall project progress" aria-valuenow={stats.progress} aria-valuemin="0" aria-valuemax="100">
          <span style={{ width: `${stats.progress}%` }} />
        </div>
        <span>{stats.completed} of {stats.total} tasks complete</span>
      </article>
    </section>
  );
}
