import { useCallback, useEffect, useState } from 'react';
import { fetchProjectActivities } from '../api/activity.js';
import {
  formatActivityDate,
  filterTaskActivities,
  getActivitySummary,
  getActorName,
  hasMoreActivityPages,
  sortActivities,
} from './activityTimeline.utils.js';

const PAGE_SIZE = 20;

function ActivityItem({ activity }) {
  const timestamp = formatActivityDate(activity.createdAt);
  return (
    <li className="activity-item">
      <span className="activity-marker" aria-hidden="true" />
      <div className="activity-card">
        <p className="activity-description">
          <strong>{getActorName(activity.actor)}</strong>{' '}
          {getActivitySummary(activity)}
        </p>
        <time
          className="activity-time"
          dateTime={timestamp.dateTime}
          aria-label={timestamp.label}
        >
          {timestamp.label}
        </time>
      </div>
    </li>
  );
}

export default function ActivityTimeline({ projectId, taskId }) {
  const [activities, setActivities] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const loadPage = useCallback(async (nextPage, signal) => {
    const result = await fetchProjectActivities({
      projectId,
      page: nextPage,
      limit: PAGE_SIZE,
      signal,
    });
    const taskEvents = filterTaskActivities(result.activities, taskId);

    setActivities((current) => {
      const merged = new Map(current.map((event) => [event.id, event]));
      taskEvents.forEach((event) => merged.set(event.id, event));
      return sortActivities([...merged.values()]);
    });
    setPage(nextPage);
    setHasMore(hasMoreActivityPages(result.pagination, nextPage));
  }, [projectId, taskId]);

  useEffect(() => {
    const controller = new AbortController();
    setActivities([]);
    setPage(1);
    setHasMore(true);
    setLoading(true);
    setError('');

    loadPage(1, controller.signal)
      .catch((loadError) => {
        if (loadError.name !== 'AbortError') setError(loadError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [loadPage]);

  const handleLoadMore = async () => {
    setLoadingMore(true);
    setError('');
    try {
      await loadPage(page + 1);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRetry = () => {
    setLoading(true);
    setError('');
    loadPage(1)
      .catch((loadError) => setError(loadError.message))
      .finally(() => setLoading(false));
  };

  if (loading) {
    return <div className="activity-state" role="status">Loading task activity…</div>;
  }

  if (error && activities.length === 0) {
    return (
      <div className="activity-state activity-error" role="alert">
        <p>{error}</p>
        <button className="activity-button" type="button" onClick={handleRetry}>Try again</button>
      </div>
    );
  }

  return (
    <section className="activity-panel" aria-labelledby="activity-heading">
      <div className="activity-panel-heading">
        <div>
          <p className="eyebrow">TASK HISTORY</p>
          <h2 id="activity-heading">Activity timeline</h2>
          <p className="activity-subtitle">A chronological record of changes and collaboration.</p>
        </div>
        <span className="activity-count">{activities.length} {activities.length === 1 ? 'event' : 'events'}</span>
      </div>

      {activities.length === 0 && !hasMore ? (
        <div className="activity-state">
          <span className="activity-empty-icon" aria-hidden="true">◷</span>
          <h3>No activity yet</h3>
          <p>Task creation, updates, assignments and comments will appear here.</p>
        </div>
      ) : (
        <ol className="activity-list" aria-label="Task activity events">
          {activities.map((activity) => <ActivityItem key={activity.id} activity={activity} />)}
        </ol>
      )}

      {error && activities.length > 0 && <p className="activity-inline-error" role="alert">{error}</p>}
      {hasMore && (
        <button
          className="activity-button"
          type="button"
          onClick={handleLoadMore}
          disabled={loadingMore}
        >
          {loadingMore ? 'Loading…' : 'Load older activity'}
        </button>
      )}
    </section>
  );
}
