import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useOptionalPreferences } from '../../context/usePreferences.js';
import { DEFAULT_ACTIVITY_LIMIT, fetchProjectTaskActivity } from './activityApi.js';
import {
  formatActivitySummary,
  formatActivityTimestamp,
  formatActorName,
  getActorInitials,
  mergeChronologicalEvents
} from './activityFormatters.js';
import './activity.css';

export default function TaskActivityTimeline({
  projectId,
  taskId,
  fetchActivity = fetchProjectTaskActivity,
  initialLimit = DEFAULT_ACTIVITY_LIMIT,
  locale,
  title = 'Task Activity'
}) {
  const headingId = useId();
  const preferences = useOptionalPreferences();
  const effectivePreferences = locale ? { ...preferences, locale } : preferences;
  const [events, setEvents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [loadMoreError, setLoadMoreError] = useState(null);
  const isMountedRef = useRef(true);
  const isLoadingMoreRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadInitial = useCallback(
    async (signal) => {
      setIsLoading(true);
      setError(null);
      setLoadMoreError(null);

      try {
        const result = await fetchActivity({ projectId, taskId, page: 1, limit: initialLimit, signal });
        if (!isMountedRef.current || signal?.aborted) return;

        setEvents(mergeChronologicalEvents([], result.items));
        setPagination(result.pagination);
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted || !isMountedRef.current) return;
        setError(err?.message || 'Unable to load task activity.');
        setEvents([]);
        setPagination(null);
      } finally {
        if (isMountedRef.current && !signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [fetchActivity, initialLimit, projectId, taskId]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadInitial(controller.signal);
    return () => controller.abort();
  }, [loadInitial]);

  const handleLoadMore = async () => {
    if (isLoadingMoreRef.current || !pagination?.hasNextPage) return;

    const nextPage = (pagination.page || 1) + 1;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const result = await fetchActivity({ projectId, taskId, page: nextPage, limit: initialLimit });
      if (!isMountedRef.current) return;

      setEvents((prev) => mergeChronologicalEvents(prev, result.items));
      setPagination(result.pagination);
    } catch (err) {
      if (!isMountedRef.current) return;
      setLoadMoreError(err?.message || 'Unable to load more activity.');
    } finally {
      isLoadingMoreRef.current = false;
      if (isMountedRef.current) {
        setIsLoadingMore(false);
      }
    }
  };

  return (
    <section className="task-activity-panel" aria-labelledby={headingId} aria-busy={isLoading || isLoadingMore}>
      <header className="task-activity-header">
        <div>
          <h2 id={headingId} className="task-activity-title">{title}</h2>
          {!isLoading && !error && (
            <p className="task-activity-count">
              {events.length === 1 ? '1 event' : `${events.length} events`}
            </p>
          )}
        </div>
      </header>

      {isLoading && (
        <div className="task-activity-state" role="status" aria-live="polite">
          Loading task activity...
        </div>
      )}

      {!isLoading && error && (
        <div className="task-activity-state task-activity-error" role="alert">
          <p>{error}</p>
          <button type="button" className="task-activity-btn" onClick={() => loadInitial()}>
            Retry
          </button>
        </div>
      )}

      {!isLoading && !error && events.length === 0 && (
        <div className="task-activity-state" role="status">
          No activity yet for this task.
        </div>
      )}

      {!isLoading && !error && events.length > 0 && (
        <>
          <ol className="task-activity-list">
            {events.map((event) => {
              const actorName = formatActorName(event.actor);
              const initials = getActorInitials(actorName);
              const summary = formatActivitySummary(event);
              const timestamp = formatActivityTimestamp(event.createdAt, effectivePreferences);

              return (
                <li key={event.id} className="task-activity-item">
                  <span className="task-activity-avatar" aria-hidden="true">
                    {initials}
                  </span>
                  <div className="task-activity-body">
                    <p className="task-activity-text">
                      <strong className="task-activity-actor">{actorName}</strong>{' '}
                      <span className="task-activity-summary">{summary}</span>
                    </p>
                    <time
                      className="task-activity-time"
                      dateTime={timestamp.iso || undefined}
                      aria-label={timestamp.ariaLabel}
                      title={timestamp.ariaLabel}
                    >
                      {timestamp.display}
                    </time>
                  </div>
                </li>
              );
            })}
          </ol>

          {loadMoreError && (
            <div className="task-activity-inline-error" role="alert">
              <span>{loadMoreError}</span>
              <button type="button" className="task-activity-btn" onClick={handleLoadMore}>
                Retry
              </button>
            </div>
          )}

          {pagination?.hasNextPage && (
            <div className="task-activity-footer">
              <button
                type="button"
                className="task-activity-btn"
                onClick={handleLoadMore}
                disabled={isLoadingMore}
              >
                {isLoadingMore ? 'Loading more...' : 'Load more'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
