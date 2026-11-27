-- dequeue.lua — atomically take one job id using WEIGHTED priority and move it into this
-- worker's processing list.
--
-- KEYS[1]       processing list for this worker   (tf:processing:{worker})
-- KEYS[2]       paused-queues set                  (tf:paused)
-- KEYS[3..n+2]  ready lists                        (tf:q:high, tf:q:default, tf:q:low)
-- ARGV[1]       random number r in [0, 1) supplied by the caller (scripts must stay deterministic)
-- ARGV[2..n+1]  queue names, matching KEYS[3..n+2]
-- ARGV[n+2..]   integer weights, matching the names (e.g. 6, 3, 1)
--
-- Among queues that are non-empty, not paused and have weight > 0, queue i is chosen with
-- probability weight_i / sum(weights). With 6:3:1 and all queues busy, `low` still gets ~10%
-- of dequeues, so it can never be starved. Empty queues don't "use up" their share.
--
-- Returns {queue_name, job_id} or false when nothing is available.
local n = #KEYS - 2
local r = tonumber(ARGV[1])
local eligible = {}
local total = 0

for i = 1, n do
  local name = ARGV[1 + i]
  local weight = tonumber(ARGV[1 + n + i])
  if weight > 0
      and redis.call('SISMEMBER', KEYS[2], name) == 0
      and redis.call('LLEN', KEYS[2 + i]) > 0 then
    total = total + weight
    eligible[#eligible + 1] = i
  end
end

if total == 0 then
  return false
end

local target = r * total
local chosen = eligible[#eligible]
local acc = 0
for _, i in ipairs(eligible) do
  acc = acc + tonumber(ARGV[1 + n + i])
  if target < acc then
    chosen = i
    break
  end
end

local id = redis.call('LMOVE', KEYS[2 + chosen], KEYS[1], 'RIGHT', 'LEFT')
return {ARGV[1 + chosen], id}
