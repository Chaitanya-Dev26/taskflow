-- dequeue.lua — atomically take one job id from the first non-paused, non-empty
-- priority queue and move it into this worker's processing list.
--
-- KEYS[1]   processing list for this worker   (tf:processing:{worker})
-- KEYS[2]   paused-queues set                  (tf:paused)
-- KEYS[3..] ready lists in priority order      (tf:q:high, tf:q:default, tf:q:low)
-- ARGV[i]   queue name matching KEYS[i + 2]
--
-- Returns {queue_name, job_id} or false when nothing is available.
-- Because LMOVE and the processing-list write are one atomic step, a worker that
-- crashes right after dequeuing still has the id in its processing list, where the
-- reaper will find it.
for i = 3, #KEYS do
  local name = ARGV[i - 2]
  if redis.call('SISMEMBER', KEYS[2], name) == 0 then
    local id = redis.call('LMOVE', KEYS[i], KEYS[1], 'RIGHT', 'LEFT')
    if id then
      return {name, id}
    end
  end
end
return false
