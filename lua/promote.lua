-- promote.lua — atomically move due jobs from the delayed sorted set to their ready lists.
--
-- KEYS[1]   delayed sorted set (tf:delayed); members are "<queue>|<job_id>", score = run_at ms
-- KEYS[2..] ready lists, in the same order as the queue names in ARGV[3..]
-- ARGV[1]   now in epoch milliseconds
-- ARGV[2]   max number of jobs to promote in this call
-- ARGV[3..] queue names (high, default, low)
--
-- Returns the number of jobs promoted. Members whose queue is unknown go to the LAST list
-- (lowest priority) rather than being dropped, so no job is ever lost.
local due = redis.call('ZRANGE', KEYS[1], '-inf', ARGV[1], 'BYSCORE', 'LIMIT', 0, tonumber(ARGV[2]))
if #due == 0 then
  return 0
end

local key_for = {}
for i = 3, #ARGV do
  key_for[ARGV[i]] = KEYS[i - 1]
end
local fallback = KEYS[#KEYS]

for _, member in ipairs(due) do
  local sep = string.find(member, '|', 1, true)
  local queue, id
  if sep then
    queue = string.sub(member, 1, sep - 1)
    id = string.sub(member, sep + 1)
  else
    queue = ''
    id = member
  end
  redis.call('LPUSH', key_for[queue] or fallback, id)
end
redis.call('ZREM', KEYS[1], unpack(due))
return #due
