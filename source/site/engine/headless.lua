-- Runs the calculator (PoE2) without its window, so our tree page can use its calculations.
--
-- the calculator draws everything through a graphics program of its own ("SimpleGraphic"). Its calculations do not
-- need any of that, so every drawing, window and keyboard function it calls is given a stand-in here that does nothing.
-- Then its own start-up file (Launch.lua) runs as normal, and a build is loaded from the calculator's XML.
--
-- Loaded by tools/eng_engine.py, which sets ENG_DIR (the app's folder) and ENG_USER (a folder of ours for its settings,
-- so the user's own the calculator settings are never touched) before this file runs.
-- the calculator is MIT licensed (Copyright (c) 2016 David Gowor; its LICENSE.md is in the app's folder).

local ENG_DIR, ENG_USER = ENG_DIR, ENG_USER
arg = arg or {}                 -- the app reads its command line here; there is none

-- ------------------------------------------------------------------ the app's call-backs
local callbacks, mainObject = {}, nil
function SetCallback(name, f) callbacks[name] = f end
function GetCallback(name) return callbacks[name] end
function SetMainObject(o) mainObject = o end
function runCallback(name, ...)
  if callbacks[name] then return callbacks[name](...) end
  if mainObject and mainObject[name] then return mainObject[name](mainObject, ...) end
end

-- ------------------------------------------------------------------ images: none are drawn
local imageHandle = {}
imageHandle.__index = imageHandle
function NewImageHandle() return setmetatable({ valid = false }, imageHandle) end
function imageHandle:Load() self.valid = true end
function imageHandle:Unload() self.valid = false end
function imageHandle:IsValid() return self.valid end
function imageHandle:IsLoading() return false end
function imageHandle:SetLoadingPriority() end
function imageHandle:ImageSize() return 1, 1 end

-- ------------------------------------------------------------------ drawing and the window: nothing to draw
function RenderInit() end
function GetScreenSize() return 1920, 1080 end
function GetScreenScale() return 1 end
function GetDPIScaleOverridePercent() return 1 end
function SetDPIScaleOverridePercent() end
function SetClearColor() end
function SetDrawLayer() end
function GetDrawLayer() return 0, 0 end
function SetViewport() end
function SetDrawColor() end
function DrawImage() end
function DrawImageQuad() end
function DrawString() end
function DrawStringWidth(height, font, text) return #(text or "") * (height or 1) / 2 end
function DrawStringCursorIndex() return 0 end
function StripEscapes(text) return (text or ""):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "") end
function GetAsyncCount() return 0 end
function SetWindowTitle() end
function GetCursorPos() return 0, 0 end
function SetCursorPos() end
function ShowCursor() end
function IsKeyDown() return false end
function Copy() end
function Paste() return "" end
function TakeScreenshot() end
function SetProfiling() end
function Restart() end
function Exit() end
function OpenURL() end
function SpawnProcess() end
function GetCloudProvider() return nil, nil, nil end
function ConPrintf(fmt, ...) end
print = function() end          -- the answers go back on standard output, so nothing else may be printed there
function ConPrintTable() end
function ConExecute() end
function ConClear() end

-- ------------------------------------------------------------------ files and paths
function GetScriptPath() return ENG_DIR end
function GetRuntimePath() return ENG_DIR end
function GetUserPath() return ENG_USER end
function GetWorkDir() return ENG_DIR end
function SetWorkDir() end
local WINDOWS = package.config:sub(1, 1) == "\\"
if not MakeDir then
  function MakeDir(path)
    if WINDOWS then os.execute('mkdir "' .. path:gsub("/", "\\") .. '" 2>nul')
    else os.execute("mkdir -p '" .. path:gsub("'", "'\\''") .. "' 2>/dev/null") end
  end
end
function RemoveDir() end
function NewFileSearch() return nil end
function GetTime() return math.floor(os.clock() * 1000) end
-- build codes are opened by our own Python side, so these are not needed for a calculation
function Deflate() return "" end
function Inflate() return "" end

-- ------------------------------------------------------------------ helper scripts the app runs alongside: none here
function LaunchSubScript() return nil end
function AbortSubScript() end
function IsSubScriptRunning() return false end

-- ------------------------------------------------------------------ loading its own code
function LoadModule(name, ...)
  if not name:match("%.lua$") then name = name .. ".lua" end
  local f, err = loadfile(ENG_DIR .. "/" .. name)
  if not f then error("LoadModule could not load " .. name .. ": " .. tostring(err)) end
  return f(...)
end
function PLoadModule(name, ...)
  if not name:match("%.lua$") then name = name .. ".lua" end
  local f, err = loadfile(ENG_DIR .. "/" .. name)
  if not f then return "could not load " .. name .. ": " .. tostring(err) end
  local r = { pcall(f, ...) }
  if r[1] then table.remove(r, 1); return nil, unpack(r) end
  return r[2]
end
function PCall(f, ...)
  local r = { pcall(f, ...) }
  if r[1] then table.remove(r, 1); return nil, unpack(r) end
  return r[2]
end

package.path = ENG_DIR .. "/?.lua;" .. ENG_DIR .. "/lua/?.lua;" .. ENG_DIR .. "/lua/?/init.lua;" .. package.path
package.cpath = ENG_DIR .. (WINDOWS and "/?.dll;" or "/?.so;") .. package.cpath
local realRequire = require
-- lua-utf8 is a compiled add-on (calculator/lua-utf8.dll on Windows). The app uses it only to put separators into numbers and
-- to move the caret in text boxes, where Lua's own string functions do the same for the plain text a calculation
-- has; so where the add-on is not there (Linux, a Mac), they stand in for it.
local utf8Plain = { reverse = string.reverse, match = string.match, gsub = string.gsub, sub = string.sub, find = string.find,
  len = string.len, lower = string.lower, upper = string.upper, char = string.char, byte = string.byte, format = string.format,
  next = function(s, i, step) step = step or 1; local j = (i or 0) + step; if j < 1 or j > #s then return nil end return j end }
function require(name)
  if name == "lcurl.safe" or name == "lua-profiler" then return nil end   -- downloads and profiling: not used here
  if name == "lua-utf8" then
    local ok, m = pcall(realRequire, name)
    if ok then return m end
    package.loaded[name] = utf8Plain
    return utf8Plain
  end
  return realRequire(name)
end

-- ------------------------------------------------------------------ start the app
dofile(ENG_DIR .. "/Launch.lua")
mainObject.continuousIntegrationMode = true     -- the app's own switch for running without a window (no update checks)
runCallback("OnInit")
runCallback("OnFrame")
if mainObject.promptMsg then error("The calculator did not start: " .. tostring(mainObject.promptMsg)) end
mainObject.main.disableDevAutoSave = true      -- its own switch: it wrote the last build (your own character too) to calculator/Builds/~~temp~~.xml at every new one (27 Dec 2026)
ENG = mainObject                -- the app's main object, for tools/eng_engine.py
-- Launch.lua lets what is thrown away grow to four times what is in use before it is cleared: over a gigabyte after a few builds, and Lua gives
-- none of it back to the PC. At twice, a calculation takes the same processor time and the calculator half the memory (27 Dec 2026)
collectgarbage("setpause", 200)
collectgarbage("collect")

-- ------------------------------------------------------------------ the tree as sent is the tree worked out
-- the calculator takes off, on loading, every passive it cannot trace back to the class start, unless the jewel that
-- allows it (From Nothing, Controlled Metamorphosis, Split Personality, a Pathfinder's Path Seeker) is in the build,
-- read, and in a socket that is itself joined up; it also took off an amulet's anointed notable. Our pages and the
-- program apply the tree's rules themselves (model.js) and send only the passives a build really holds, so the engine
-- keeps every one: each is marked the way the calculator marks a passive an item grants (isFreeAllocate), which
-- counts as joined. Checked on all 282 builds (13 Dec 2026): the 200 that lost nothing give exactly the same numbers;
-- 53 had lost tree passives, most of them nearly their whole tree (a From Nothing jewel missing from a guide's list, a
-- tree grown from another class's start), and 29 their anointed notable. ENG_PRUNE_TREE = true: the old way, for tests.
do
  local spec = common.classes["PassiveSpec"]
  if not spec then LoadModule("Classes/PassiveSpec"); spec = common.classes["PassiveSpec"] end
  -- a From Nothing whose text gives no radius (typed or pasted without it) made the calculator break off: it is Small
  local leap = spec.NodesInIntuitiveLeapLikeRadius
  local function small(item) if item and item.jewelData and item.jewelData.fromNothingKeystone and not item.jewelRadiusIndex then item.jewelRadiusIndex = 1 end end
  spec.NodesInIntuitiveLeapLikeRadius = function(self, node)
    local id = self.jewels[node.id]
    if id and id > 0 then small(self:GetJewel(id)) end
    return leap(self, node)
  end
  local orig = spec.BuildAllDependsAndPaths
  spec.BuildAllDependsAndPaths = function(self)
    for _, id in pairs(self.jewels or {}) do if id > 0 then small(self:GetJewel(id)) end end
    if not ENG_PRUNE_TREE then
      for _, node in pairs(self.allocNodes) do
        if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and node.isFreeAllocate == nil then node.isFreeAllocate = true end
      end
    end
    return orig(self)
  end
end

-- ------------------------------------------------------------------ what tools/eng_engine.py calls
local function build() return mainObject.main.modes["BUILD"] end
-- the calculator keeps each skill's last numbers in GlobalCache, by skill, across builds; its own headless loader
-- (HeadlessWrapper.lua newBuild) wipes it before a new build. Without that, a skill set off by another (Cast on
-- Critical, Cast on Elemental Ailment) took its source from the build calculated before (19 Dec 2026: the same build
-- gave 1.3, 0.64 or 0.25 casts a second by what ran first)
-- (ourAlsoRun, tools/eng_hooks_gems.py: on while a skill's other parts are worked out; it stayed on when that broke off, 28 Dec 2026)
local function fresh() ourAlsoRun, ourShared = nil, nil if GlobalCache and GlobalCache.cachedData and wipeGlobalCache then wipeGlobalCache() end end

-- Opens a build and draws one frame. the calculator does not raise its errors: it shows them in a box and goes to its
-- build list, which this headless copy cannot leave. The numbers of the build before then came back for every build after
-- it, with no error at all, until the program was started again (23 Dec 2026). So: the box is read as the error it is, and
-- a mode an error left half open is dropped, not closed, and its build page is put back to what it was before any build (half a
-- tree or item tab left on it made every build after it fail as well).
local clean
local function wipeBuild()
  local b = build()
  if not b or not clean then return end
  for k in pairs(b) do if clean[k] == nil then b[k] = nil end end
  for k, v in pairs(clean) do b[k] = v end
  if type(b.controls) == "table" then for k in pairs(b.controls) do b.controls[k] = nil end end
end
local function frame()
  mainObject.promptMsg = nil
  runCallback("OnFrame")
  local said, m = mainObject.promptMsg, mainObject.main
  if said or m.mode ~= "BUILD" then
    mainObject.promptMsg, m.mode, m.newMode = nil, nil, nil
    wipeBuild()
    said = tostring(said or "it could not be opened"):gsub("%^%d", ""):gsub("^Error:%s*", ""):gsub("\n.*", "")
    error("The calculator could not work this build out: " .. said, 0)
  end
end
local function open(...)
  fresh()
  local m = mainObject.main
  if not clean and build() then clean = {}; for k, v in pairs(build()) do clean[k] = v end end
  if m.mode ~= "BUILD" then m.mode = nil end
  m:SetMode("BUILD", false, ...)
  frame()
end

-- our settings for the campaign's quest rewards (tools/eng_words/quests.lua, all on until said otherwise), switched off
local function questSettingsOff(set)
  for _, quest in ipairs(data.questRewards or {}) do
    if quest.useConfig == true then
      local var = "quest" .. quest.Description .. quest.Area .. quest.Info
      if quest.Stat then set.input[var] = false else set.input[var] = "None" end
    end
  end
end

-- The quest rewards a guide's step or a character has come as lines (page_to_xml, "Quest rewards"), and the quest boxes stood at "Nothing"
-- beside them: a reward picked there was added to the one already counted (27 Dec 2026: two charm slots for one). Each reward's lines go into
-- the box of its own quest instead, so another pick takes its place. byHand: the boxes the page set itself, whose pick stays.
-- ourQuestBoxes: { box, which choice, its lines }; lines no quest here has stay as they are.
local ourQuestBoxes
local function plainLine(l) return (l:lower():gsub("global ", ""):gsub("^%s+", ""):gsub("%s+$", "")) end
local function unesc(s) return (s:gsub("&#10;", "\n"):gsub("&apos;", "'"):gsub("&#x27;", "'"):gsub("&#39;", "'"):gsub("&quot;", '"'):gsub("&lt;", "<"):gsub("&gt;", ">"):gsub("&amp;", "&")) end
local function esc(s) return (s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"):gsub('"', "&quot;")) end
-- (done in the build's own text before it is opened: afterwards it had to be worked out a second time)
local BLOCK = '(<CustomModifierBlock title="Quest rewards" enabled="true">)([^<]*)(</CustomModifierBlock>)'
local function questLinesIntoBoxes(xml)
  ourQuestBoxes = nil
  local byHand = xml:match('<Build [^>]* ourQuest="([^"]*)"')
  local from, to, _, text = xml:find(BLOCK)
  if not (byHand and from) then return xml end
  local lines, hand = {}, {}
  for l in unesc(text):gmatch("[^\r\n]+") do if l:match("%S") then lines[#lines + 1] = l end end
  for v in unesc(byHand):gmatch("[^\n]+") do hand[v] = true end
  -- the places in lines where every line of this reward stands, or nil
  local function find(reward)
    local took = {}
    for l in reward:gmatch("[^\r\n]+") do
      local hit
      for i, x in ipairs(lines) do if not took[i] and plainLine(x) == plainLine(l) then hit = i; break end end
      if not hit then return end
      took[hit] = true
    end
    return next(took) and took or nil
  end
  local boxes, inputs, set = {}, {}, {}
  for _, quest in ipairs(data.questRewards or {}) do
    if quest.useConfig == true then
      for i, reward in ipairs(quest.Options or { quest.Stat }) do
        local took = find(reward)
        if took then
          local var, rest = "quest" .. quest.Description .. quest.Area .. quest.Info, {}
          for k, x in ipairs(lines) do if not took[k] then rest[#rest + 1] = x end end
          lines = rest
          boxes[#boxes + 1] = { var, quest.Options and i or 0, quest.Options and reward or true }
          if not hand[var] then
            set[var] = true
            inputs[#inputs + 1] = '<Input name="' .. esc(var) .. '" ' .. (quest.Options and 'string="' .. esc(reward) .. '"' or 'boolean="true"') .. "/>"
          end
          break
        end
      end
    end
  end
  if #boxes == 0 then return xml end
  boxes.left = table.concat(lines, "; ")
  ourQuestBoxes = boxes
  local block = table.concat(inputs) .. (#lines > 0 and '<CustomModifierBlock title="Quest rewards" enabled="true">' .. esc(table.concat(lines, "\n")) .. "</CustomModifierBlock>" or "")
  -- (a character's own boxes were all sent as off)
  local head = xml:sub(1, from - 1):gsub('<Input name="(quest[^"]*)" [^>]*/>', function(n) if set[unesc(n)] then return "" end end)
  return head .. block .. xml:sub(to + 1)
end
-- "Extra lines" on the page (27 Dec 2026): typed lines, or a whole Waystone, Tablet, Relic or Logbook copied in the game. Only its modifiers
-- go on; ourExtra keeps them for the page to say what each did: { what was pasted, the line as it is read, its mods }.
local ourExtra
local EXTRA = '(<CustomModifierBlock title="Extra lines" enabled="true">)([^<]*)(</CustomModifierBlock>)'
local PROPS = { "Item Class", "Rarity", "Item Level", "Waystone Tier", "Revives Available", "Monster Pack Size", "Magic Monsters", "Rare Monsters", "Item Rarity", "Waystone Drop Chance", "Monster Effectiveness", "Area Level", "Stack Size", "Quality", "Requires", "Note", "Limited to" }
local HELP = { "^Can be used in", "^Can only be used", "^Place ", "^Right.click", "^Shift.click", "^Travel to", "^Take this", "^Use this", "^This item can be", "^Corrupted$", "^Unidentified$", "^Mirrored$", "^Sanctified$", "^Twice Corrupted$" }
local function extraLines(text)
  local out, inItem, header, help, tier, relic = {}, false, false, false, nil, false
  -- (these change what the Relics pasted with them give)
  local low, share = "\n" .. text:lower() .. "\n", 100
  if low:find("\nhas enchanted urn%s*\n") then share = share + 30 end
  if low:find("\nhas forgotten traditions%s*\n") then share = share - 50 end
  if low:find("\nhas orb of negation%s*\n") then share = 0 end
  for said in text:gmatch("[^\r\n]+") do
    said = said:gsub("\194\160", " "):gsub("^%s+", ""):gsub("%s+$", "")
    local prop = said:match("^(%u[%a' ]-): ?")
    if said:match("^Item Class:") or said:match("^Rarity:") and not header then inItem, header, tier, relic = true, true, nil, said:match("^Item Class: Relics") ~= nil end
    if relic and said:match("^Rarity: Unique") then relic = false end
    tier = tonumber(said:match("%(Tier (%d+)%)") or said:match("^Waystone Tier: (%d+)")) or tier
    if said:match("^%-%-%-+$") then header = false
    elseif help or said:match("^%(") then help = not said:match("%)$")
    elseif said == "" or header or said:match("^{.*}$") or prop and (inItem or isValueInArray(PROPS, prop)) then
    else
      local skip = false
      for _, p in ipairs(HELP) do skip = skip or said:match(p) ~= nil end
      local line = said:gsub("^<%w+>{{(.-)}}$", "%1"):gsub("(%d)%([%d%.%-\226\128\147]+%)", "%1"):gsub(" %(%l+%)$", ""):gsub(" \226\128\148 Unscalable Value$", "")
      if line:match("^Area has patches of Ignited Ground$") and tier then line = line .. " (Tier " .. tier .. ")" end
      if relic and share ~= 100 then line = line:gsub("%d+", function(n) return string.format("%d", math.floor(n * share / 100)) end, 1) end
      if not skip and not (relic and share == 0) then out[#out + 1] = { said = said, line = line } end
    end
  end
  return out
end
local function extraIn(xml)
  ourExtra = nil
  local from, to, _, text = xml:find(EXTRA)
  if not from then return xml end
  ourExtra = extraLines(unesc(text))
  local lines = {}
  for i, x in ipairs(ourExtra) do lines[i] = x.line end
  return xml:sub(1, from - 1) .. (#lines > 0 and '<CustomModifierBlock title="Extra lines" enabled="true">' .. esc(table.concat(lines, "\n")) .. "</CustomModifierBlock>" or "") .. xml:sub(to + 1)
end
-- what each of them did: "the line|counts", "|ask|the settings it waits for", "|none|why", "|unread"; and the Trial's own numbers
local function extraSaid(b, lines)
  if not ourExtra then return end
  local said, modDB, enemyDB, o = {}, b.calcsTab.mainEnv.modDB, b.calcsTab.mainEnv.enemyDB, b.calcsTab.mainOutput
  for _, x in ipairs(ourExtra) do
    local list, extra = modLib.parseMod(x.line)
    x.mods = list
    local state, low = "counts", x.line:lower()
    if not list or extra and extra:match("%S") then state = "unread"
    else
      local ask, silent = {}, true
      for _, m in ipairs(list) do
        local name = tostring(m.name)
        if name:match("^OurBrings:") then ask[#ask + 1] = name:sub(11) end
        if not (ourNoMaths or {})[name] and name ~= "OurNoNumber" and name ~= "LootQuantity" and name ~= "LootRarity" then silent = false end
      end
      if #ask > 0 then state = "ask|" .. table.concat(ask, ",")
      elseif silent then
        state = "none|"
        for p, why in pairs(ourNoNumber or {}) do if low:match(p) then state = "none|" .. why break end end
      end
    end
    said[#said + 1] = (x.said:gsub("[\t;|]", " ")) .. "|" .. state
  end
  local function sum(kind, name) return modDB:Sum(kind, nil, name) end
  -- Charges your Flasks gain by themselves, with "reduced Flask Charges"; those from kills are not counted
  if sum("INC", "FlaskChargesGained") ~= 0 then
    for _, r in ipairs({ "Life", "Mana" }) do
      local gen = (o[r .. "FlaskChargeGen"] or 0) * math.max(1 + (sum("INC", "FlaskChargesGained") + sum("INC", r .. "FlaskChargesGained")) / 100, 0)
      if gen > 0 then lines[#lines + 1] = "Our" .. r .. "FlaskCharges\t" .. gen end
    end
    if (o.LifeFlaskChargeGen or 0) + (o.ManaFlaskChargeGen or 0) == 0 then
      for i, x in ipairs(ourExtra) do
        if x.mods and #x.mods == 1 and x.mods[1].name == "FlaskChargesGained" then said[i] = said[i]:gsub("|counts$", "|none|your Flasks gain no Charges by themselves, and those from kills are not counted") end
      end
    end
  end
  lines[#lines + 1] = "_extra\t" .. table.concat(said, ";;")
  if modDB:HasMod("INC", nil, "OurHonour") or modDB:HasMod("MORE", nil, "OurHonour") or modDB:Override(nil, "OurHonour") or sum("BASE", "OurHonourResist") ~= 0 or enemyDB:HasMod("MORE", nil, "OurHonourLost") then
    -- Honour (keyword help): maximum Life, Energy Shield and Runic Ward, and Mana with Mind Over Matter; Resistance 75% at most, never over 90%
    local base = (o.Life or 0) + (o.EnergyShield or 0) + (o.Ward or 0) + ((b.calcsTab.mainEnv.keystonesAdded or {})["Mind Over Matter"] and o.Mana or 0)
    local resist = math.min(sum("BASE", "OurHonourResist"), 75 + sum("BASE", "OurHonourResistMax"), 90)
    lines[#lines + 1] = "OurHonour\t" .. (modDB:Override(nil, "OurHonour") or math.floor(base * (1 + sum("INC", "OurHonour") / 100) * modDB:More(nil, "OurHonour") + 0.5))
    lines[#lines + 1] = "OurHonourResist\t" .. resist
    lines[#lines + 1] = "OurHonourLost\t" .. (100 - resist) * enemyDB:More(nil, "OurHonourLost")
  end
  -- damage thrown back: a share of what your Hit deals, less what you take off a Hit of that type
  if not modDB:Flag(nil, "OurNoReflect") then
    local back = 0
    for _, t in ipairs({ "Physical", "Fire", "Cold", "Lightning" }) do
      local hit = o[t .. "HitAverage"] or o.MainHand and o.MainHand[t .. "HitAverage"] or 0
      back = back + hit * sum("BASE", t == "Physical" and "OurReflectPhysical" or "OurReflectElemental") / 100 * (o[t .. "TakenHitMult"] or 1)
    end
    if back > 0 then lines[#lines + 1] = "OurThrownBack\t" .. back end
  end
end
-- a saved code: the calculator has no such boxes any more, so what is picked in them is written as lines again
local function questBoxesIntoLines(b)
  if not ourQuestBoxes then return end
  local cfg = b.configTab
  local set, text = cfg.configSets[cfg.activeConfigSetId], {}
  for _, x in ipairs(ourQuestBoxes) do
    local v = set.input[x[1]]
    if type(v) == "string" and v ~= "None" then for l in v:gmatch("[^\r\n]+") do text[#text + 1] = (l:gsub("^%s+", "")) end
    elseif v == true and x[3] == true then
      for _, quest in ipairs(data.questRewards) do if "quest" .. quest.Description .. quest.Area .. quest.Info == x[1] then text[#text + 1] = quest.Stat end end
    end
    set.input[x[1]] = x[3] == true and false or "None"
  end
  local block
  for _, x in ipairs(set.customModsList or {}) do if x.title == "Quest rewards" then block = x end end
  if block then text[#text + 1] = block.text; block.text = table.concat(text, "\n")
  elseif #text > 0 then set.customModsList = set.customModsList or {}; table.insert(set.customModsList, 1, { title = "Quest rewards", enabled = true, text = table.concat(text, "\n") }) end
  ourQuestBoxes = nil
end

-- Elemental Storm is Fire, Cold or Lightning, whichever the Hit that set it off dealt most of, and the calculator's list of all skills took
-- its first version, which has no damage: it counted 0 (27 Dec 2026). The version for the skill that sets it off, or nil.
local STORM = "ElementalStormPlayer"
local function stormVersion(b, at)
  b.mainSocketGroup, b.buildFlag = at, true
  fresh()
  frame()
  local env = b.calcsTab.mainEnv
  local main = env and env.player and env.player.mainSkill
  local by = main and type(main.infoMessage) == "string" and main.infoMessage:match("Trigger: (.+)$")
  local best, most = nil, 0
  for _, s in ipairs(by and env.player.activeSkillList or {}) do
    if s.activeEffect.grantedEffect.name == by then
      local had = GlobalCache.cachedData[env.mode][cacheSkillUUID(s, env)]
      local hit = had and had.Env and had.Env.player.output or {}
      for i, set in ipairs(main.activeEffect.grantedEffect.statSets) do
        local v = hit[tostring(set.label) .. "HitAverage"] or 0
        if v > most then best, most = i, v end
      end
    end
  end
  return best
end

local function minionCommands(b)
  local env = b.calcsTab.mainEnv
  local main = env and env.player and env.player.mainSkill
  local m, src = main and main.minion, main and main.activeEffect and main.activeEffect.srcInstance
  if not (m and src and m.activeSkillList) then return {} end
  local own = math.max(math.min(src.ourOwnSkill or src.skillMinionSkill or 1, #m.activeSkillList), 1)
  local granted, out, ownName = {}, {}, nil
  for id, n in pairs(b.spec and b.spec.nodes or {}) do
    for _, l in ipairs(n.sd or {}) do
      local nm = tostring(l):match("^Grants Skill: (.+)$")
      if nm then granted[nm] = granted[nm] or env.allocNodes[id] ~= nil end
    end
  end
  local all, seen, has = {}, {}, {}
  for i, s in ipairs(m.activeSkillList) do
    has[s.activeEffect.grantedEffect.id] = i
    if i == 1 or s.activeEffect.grantedEffect.id ~= src.ourMonsterSkill then all[#all + 1] = { i, s.activeEffect.grantedEffect, s.skillModList and s.skillModList:Flag(nil, "Condition:CommandableSkill") } end
  end
  local last = #m.activeSkillList + ((has[src.ourMonsterSkill or ""] or 1) > 1 and 0 or 1)
  for _, id in ipairs(m.minionData and m.minionData.ourSkills or {}) do if data.skills[id] and (not has[id] or has[id] > 1 and id == src.ourMonsterSkill) then all[#all + 1] = { last, data.skills[id], false, true } end end
  for _, x in ipairs(all) do
    local i, ge, command, ours = x[1], x[2], x[3], x[4]
    if granted[ge.name] ~= false then
      local does, sets = {}, ge.statSets or {}
      for p, set in ipairs(sets) do
        local none = not (ge.skillTypes[SkillType.Hit] or ge.skillTypes[SkillType.DamageOverTime] or set.baseFlags and set.baseFlags.hit)
        local hurts = command or ge.skillTypes[SkillType.Attack] and not ge.skillTypes[SkillType.Spell]
        for _, st in ipairs(set.stats or {}) do
          if st == "base_deal_no_damage" or st == "display_statset_no_hit_damage" then none = true elseif st:find("base_%a+_damage$") or st:find("damage_to_deal_per_minute$") then hurts = true end
        end
        -- (Gas Arrow's cloud deals no Hit, but it Poisons)
        for _, st in ipairs(command and set.stats or {}) do if st == "display_skill_poisons_without_hit" then none = false end end
        -- (of a minion's own first skill only the first kind, but of a beast or spectre all: which of them it starts with is chance)
        if not none and hurts and (command or i ~= own or data.spectres[m.type or ""]) then does[#does + 1] = p end
      end
      for _, p in ipairs(does) do
        local label = tostring(sets[p].label or p)
        if label == "Hidden" then label = command and "the clone's explosion" or "part " .. p end      -- (Kelari's Deception: the game has no word for it there)
        local name = ge.name .. (#sets > 1 and label ~= ge.name and ", " .. label or "")
        if i == own and p == 1 then ownName, seen[name] = name, 1
        else
          if not command then      -- (two attacks of one name: told apart by a number)
            seen[name] = (seen[name] or 0) + 1
            if seen[name] > 1 then name = name .. " " .. seen[name] end
          end
          out[#out + 1] = { at = i, id = ge.id, set = p, name = name, own = not command or nil, ours = ours }
        end
      end
    end
  end
  local first = m.activeSkillList[own]
  return out, { name = ownName or tostring(first.activeEffect.grantedEffect.name), command = first.skillModList and first.skillModList:Flag(nil, "Condition:CommandableSkill") }, src, main, own
end

-- The total ("Every skill marked for full damage") is of what the minions do by themselves: how often a player presses a Command is in no
-- table, so a picked one changes the main skill's own numbers only. The total is worked out with the pick put away.
local PICK = { "skillMinionSkill", "skillMinionSkillCalcs", "skillMinionSkillStatSetIndexLookup", "skillMinionSkillStatSetIndexLookupCalcs" }
local function totalWithoutCommand(calcs, src, was)
  calcs.ourTotal = calcs.ourTotal or calcs.calcFullDPS
  if not src then calcs.calcFullDPS = calcs.ourTotal return end
  calcs.calcFullDPS = function(...)
    local now = {}
    for _, k in ipairs(PICK) do now[k], src[k] = src[k], was[k] end
    local r = { pcall(calcs.ourTotal, ...) }
    for _, k in ipairs(PICK) do src[k] = now[k] end
    if not r[1] then error(r[2], 0) end
    return unpack(r, 2, table.maxn(r))
  end
end

local function pickCommand(b, want)
  local id, set = want:match("^([%w_]+):(%d+)$")
  local list, _, src, main, own = minionCommands(b)
  for _, c in ipairs(id and list or {}) do
    if c.id == id and c.set == tonumber(set) then
      local was = { skillMinionSkill = own, skillMinionSkillCalcs = own, [PICK[3]] = src[PICK[3]], [PICK[4]] = src[PICK[4]] }
      src.ourOwnSkill, src.ourCommand, src.ourMonsterSkill = own, want, c.ours and c.id or nil
      src.ourCommandUse = { c.at, function(e) return e.modDB:Sum("BASE", nil, "Multiplier:OurCommandUses") / 60 end, cap = true, sets = { [main.activeEffect.grantedEffect.id] = { [c.at] = c.set } } }
      src.skillMinionSkill, src.skillMinionSkillCalcs = c.at, c.at
      src[PICK[3]] = { [main.activeEffect.grantedEffect.id] = { [c.at] = c.set } }
      src[PICK[4]] = src[PICK[3]]
      totalWithoutCommand(b.calcsTab.calcs, src, was)
      b.buildFlag = true
      fresh()
      frame()
      return
    end
  end
end

-- Has it dealt a Critical Hit Recently (in the last 4 seconds)? the calculator leaves that to a box, off until it is ticked, so "if you haven't
-- dealt a Critical Hit Recently" counted on every build, also on those that hardly do anything else (31 Dec 2026: 76 of 361 builds have a line
-- of either kind). It is so here when one of the skills that count for the damage, used as its numbers have it, lands one in 4 seconds nine times
-- out of ten or more: its chance and its uses a second say how often. Not a totem's, a trap's or a minion's: those are not your own. The box
-- still wins, on or off. (ourCritLately is read by tools/eng_hooks_rest.py)
local CRIT_LATELY = { "CritRecently", "SkillCritRecently", "CritInPast8Sec" }
local function critLately(b)
  local env, asked = b.calcsTab.mainEnv, false
  if not (env and env.conditionsUsed and env.player) then return end
  for _, var in ipairs(CRIT_LATELY) do asked = asked or env.conditionsUsed[var] ~= nil end
  if not asked then return end
  for _, c in pairs(GlobalCache.cachedData.MAIN) do
    local skill = c.ActiveSkill
    local set = skill and skill.activeEffect and skill.activeEffect.statSet
    local f = set and set.skillFlags or {}
    local counts = skill and (skill == env.player.mainSkill or skill.socketGroup and skill.socketGroup.enabled and skill.socketGroup.includeInFullDPS)
    if counts and f.hit and not (f.fakeHit or f.trap or f.mine or f.totem or skill.minion) and (tonumber(c.TotalDPS) or 0) > 0 then
      local chance, speed = math.max(0, math.min(100, tonumber(c.CritChance) or 0)) / 100, tonumber(c.Speed) or 0
      if speed > 0 and 1 - (1 - chance) ^ (speed * 4) >= 0.9 then
        ourCritLately = true
        b.buildFlag = true
        fresh()
        frame()
        return
      end
    end
  end
end

-- the loaded build as it was sent, for an item tried after one that broke off (engSwapItem)
local sent, broke
function engLoadXML(xml, name)
  sent, broke, ourCritLately = { xml, name }, nil, nil
  xml = extraIn(questLinesIntoBoxes(xml))
  open(name or "build", xml)
  local b = build()
  if not b or not b.calcsTab then error("the build did not load") end
  if b.calcsTab.calcs.ourTotal then totalWithoutCommand(b.calcsTab.calcs) end
  -- A file the calculator 0.28 or newer saved holds the quest rewards as passives of its tree: those count, not our
  -- settings as well (25 Dec 2026: +30 Spirit twice)
  for _, node in pairs(b.spec and b.spec.allocNodes or {}) do
    if node.isQuestReward then
      local cfg = b.configTab
      questSettingsOff(cfg.configSets[cfg.activeConfigSetId])
      cfg:BuildModList()
      b.buildFlag = true
      fresh()
      frame()
      break
    end
  end
  -- the main skill by its place among the skills of the answer (page_to_xml ourMain), not of the list sent: a skill an item or a passive
  -- gives takes over the row a guide lists for it, and every row after it moved up (26 Dec 2026: Raise Shield picked, and the numbers of
  -- Thundergod's Wrath shown; 0 damage on three guides' last steps)
  local head = xml:match("<Build [^>]*>") or ""
  local want, act = tonumber(head:match(' ourMain="(%d+)"')), tonumber(head:match(' ourActive="(%d+)"'))
  -- (an item tried in a slot may bring a skill or take one away: then it is the nearest one of that name)
  local called, list = head:match(' ourName="([^"]*)"'), b.skillsTab.socketGroupList or {}
  if want and called then
    called = called:gsub("&lt;", "<"):gsub("&gt;", ">"):gsub("&quot;", '"'):gsub("&amp;", "&")
    local near
    for i, x in ipairs(list) do
      if tostring(x.displayLabel or "?") .. (x.enabled and "" or " (off)") == called and (not near or math.abs(i - want) < math.abs(near - want)) then near = i end
    end
    want = near or want
  end
  -- the version of its damage picked for a skill an item or a passive gives (page_to_xml ourParts): its group is made here, so the picks sent
  -- with the gems never reached it, and picking one changed nothing (27 Dec 2026)
  local again, was = false, b.mainSocketGroup
  for i, x in ipairs(list) do
    local gem = x.gemList[1]
    local id = gem and (gem.fromItem or gem.fromTree) and gem.skillId
    if id then
      local n = tonumber((head:match(' ourParts="([^"]*)"') or ""):match("%f[%w_]" .. id .. "=(%d+)"))
      if not n and id == STORM and x.enabled and not (gem.statSet and gem.statSet[id]) then n = stormVersion(b, i) again = again or n == nil end
      if n then
        gem.statSet, gem.statSetCalcs = gem.statSet or {}, gem.statSetCalcs or {}
        gem.statSet[id], gem.statSetCalcs[id] = n, n
        again = true
      end
    end
  end
  b.mainSocketGroup = was
  local g = want and list[want]
  if again or g and (b.mainSocketGroup ~= want or act and g.mainActiveSkill ~= act) then
    if g then
      b.mainSocketGroup = want
      if act then g.mainActiveSkill = act end
    end
    b.buildFlag = true
    fresh()
    frame()
  end
  local command = head:match(' ourCommand="([^"]*)"')
  if command then pickCommand(b, command) end
  -- (one whose first skill deals no damage opens on the first Command that does: Navira's Embrace, 27 Dec 2026)
  local cmds, _, src, _, own = minionCommands(b)
  if src and not src.ourCommand and cmds[1] then
    local none = true
    for _, set in ipairs(b.calcsTab.mainEnv.player.mainSkill.minion.activeSkillList[own].activeEffect.grantedEffect.statSets or {}) do
      local dry = false
      for _, st in ipairs(set.stats or {}) do dry = dry or st == "base_deal_no_damage" end
      none = none and dry
    end
    if none then pickCommand(b, cmds[1].id .. ":" .. cmds[1].set) end
  end
  critLately(b)
  return true
end

-- The passives the loaded build really holds (ids, comma-separated): a check that every passive the page sent was taken
function engAllocNodes()
  local out = {}
  for id in pairs(build().spec.allocNodes) do out[#out + 1] = tostring(id) end
  return table.concat(out, ",")
end

-- A character as GGG's api.pathofexile.com sends it (GET /character/poe2/<name>) -> the calculator's build XML, made
-- by the calculator's own Character Import (its ImportTab), so the tree, attribute choices, weapon sets, jewels,
-- skills, supports and items come in exactly as they do there. noSwap "1" = its "Ignore weapon swap" box.
-- What GGG's answer may leave out or hold as nothing, filled in, so the calculator's import does not stop on it (its
-- docs mark the lists as "may be missing"; 23 Dec 2026: a character with no jewels list stopped with a programmer's error,
-- and one empty entry in the gear lost every item after it).
local function whole(char)
  local function list(t, words)          -- a list with its empty places closed up (words: of lines, as text or { description })
    local keys, out = {}, {}
    local function is(v) if words then return type(v) == "string" or type(v) == "table" and type(v.description) == "string" end return type(v) == "table" end
    for k, v in pairs(type(t) == "table" and t or {}) do if type(k) == "number" and is(v) then keys[#keys + 1] = k end end
    table.sort(keys)
    for _, k in ipairs(keys) do out[#out + 1] = t[k] end
    return out
  end
  local function map(t, of)              -- (of: its values are tables too, under names)
    local out = {}
    for k, v in pairs(type(t) == "table" and t or {}) do if not of or type(k) == "string" and type(v) == "table" then out[k] = v end end
    return out
  end
  local function text(v) return type(v) == "string" and v or nil end
  -- (an item with one part of the wrong kind stopped the import of the whole character; 27 Dec 2026)
  local function item(it)
    it.baseType = text(it.baseType)
    it.typeLine = text(it.typeLine) or it.baseType or ""
    it.name, it.id = text(it.name) or "", text(it.id)
    for _, k in ipairs({ "implicitMods", "explicitMods", "enchantMods", "runeMods", "flavourText" }) do if it[k] ~= nil then it[k] = list(it[k], true) end end
    for _, k in ipairs({ "properties", "requirements", "sockets", "socketedItems", "grantedSkills" }) do if it[k] ~= nil then it[k] = list(it[k]) end end
    for _, s in ipairs(it.socketedItems or {}) do s.baseType = text(s.baseType); s.typeLine = text(s.typeLine) or s.baseType or ""; s.name = text(s.name) or "" end
    if type(it.mods) ~= "table" then it.mods = nil end
    it.ilvl = tonumber(it.ilvl) or 0
    it.x = tonumber(it.x) or 0
  end
  local function gem(g)
    g.baseType = text(g.baseType)
    g.typeLine = text(g.typeLine) or g.baseType or ""
    -- (a property that says nothing stopped the whole import: "attempt to index a nil value"; 27 Dec 2026)
    local props, level = {}, false
    for _, p in ipairs(list(g.properties)) do
      local v = type(p.values) == "table" and type(p.values[1]) == "table" and p.values[1][1]
      p.name, p.values = tostring(p.name or ""), { { tostring(v or ""), 0 } }
      if p.name == "[Level]" then p.name = "Level" end
      if p.name ~= "Level" and not p.name:match("Quality") or p.values[1][1]:match("%d") then props[#props + 1] = p; level = level or p.name == "Level" end
    end
    g.properties = props
    if not level then g.corrupted = nil end      -- (its corruption's level is unknown then, and the calculator adds it up)
    if g.socketedItems then g.socketedItems = list(g.socketedItems) end
    for _, s in ipairs(g.socketedItems or {}) do gem(s) end
  end
  char.equipment, char.jewels, char.skills = list(char.equipment), list(char.jewels), list(char.skills)
  for _, l in ipairs({ char.equipment, char.jewels }) do for _, it in ipairs(l) do item(it) end end
  for _, g in ipairs(char.skills) do gem(g) end
  char.level = math.max(1, math.min(100, tonumber(char.level) or 1))
  local p = char.passives
  p.hashes, p.quest_stats = map(p.hashes), list(p.quest_stats, true)
  p.jewel_data, p.specialisations, p.skill_overrides = map(p.jewel_data, true), map(p.specialisations, true), map(p.skill_overrides, true)
  char.name, char.league, char.class = text(char.name) or "character", text(char.league), text(char.class)
end

-- What the last character brought in had that is not in the build, one name a line: the calculator leaves out an item it
-- cannot read (an unknown base, a rare not identified) without a word, and names such a gem only in a window of its own, which our pages never show. (A new league's items.)
local importLeft = {}
function engImportLeft() return table.concat(importLeft, "\n") end

-- Gems of the game the calculator has no gem for (named_gems.json, by our gem list's ids): an empty Bind Spectre, Break Endurance, the
-- skills of a Disciple of Varashta's djinn. A character with one was told "Left out, because the calculator cannot read it", and an
-- unread skill took its supports with it (26 Dec 2026). They come in by their name; ImportTab asks here (tools/eng_patch.py HOOKS).
local gemNames
function ourNamedGem(g)
  if not gemNames then
    gemNames = {}
    local f = io.open(ENG_DIR .. "/../named_gems.json", "rb")
    if f then for _, name in pairs(require("dkjson").decode(f:read("*a")) or {}) do gemNames[name] = true end f:close() end
  end
  if not gemNames[g.typeLine] then return nil end
  local level, quality, own = 1, 0, nil
  for _, p in ipairs(g.properties or {}) do
    local said = type(p.values) == "table" and type(p.values[1]) == "table" and tostring(p.values[1][1]) or ""
    local what = tostring(p.name)
    own = own or tonumber(said:match("(%d+) Levels? from Gem"))
    if what:match("Level") then level = tonumber(said:match("%d+")) or level elseif what:match("Quality") then quality = tonumber(said:match("%d+")) or quality end
  end
  return { nameSpec = g.typeLine, level = own or level, quality = quality, enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1, corrupted = g.corrupted, support = g.support }
end

-- "Spectre: Vaal Guard": the calculator finds the monster by its name and the Spirit it holds, and with another number (or none) the
-- gem came in with no monster and nothing said so; of monsters that share both, it took whichever came first, not always the same
-- (26 Dec 2026). The nearest of that name is taken here, and of equals the one guides mean (minion_ids.json).
local meant
local function theMonster(g)
  local kind, name = tostring(g.typeLine):match("^(%a+): (.+)$")
  if kind ~= "Spectre" and kind ~= "Companion" or name == "{0}" then return end
  if not meant then
    meant = {}
    local f = io.open(ENG_DIR .. "/../minion_ids.json", "rb")
    if f then meant = require("dkjson").decode(f:read("*a")) or {}; f:close() end
  end
  local field, held, prop = kind == "Spectre" and "spectreReservation" or "companionReservation", nil, nil
  for _, p in ipairs(g.properties) do
    if p.name == "Reservation" then prop = p; held = tonumber((type(p.values) == "table" and type(p.values[1]) == "table" and tostring(p.values[1][1]) or ""):match("[%d%.]+")) end
  end
  local best, off, pick = nil, nil, tostring(meant[name] or ""):gsub("|%d+$", "")
  for id, m in pairs(data.spectres or {}) do
    if m.name == name and m[field] then
      local d = held and math.abs(m[field] - held) or 0
      if not best or d < off or d == off and (id == pick or best ~= pick and id < best) then best, off = id, d end
    end
  end
  if not best then importLeft[#importLeft + 1] = g.typeLine .. " (the monster: the gem itself is in)"; return end
  if not prop then prop = { name = "Reservation" }; g.properties[#g.properties + 1] = prop end
  prop.values = { { tostring(data.spectres[best][field]) .. (kind == "Spectre" and " [Spirit]" or "% [Spirit]"), 0 } }
  return best
end
local function setMonsters(b, wanted)
  for _, group in ipairs(b.skillsTab.socketGroupList) do
    for _, g in ipairs(group.gemList) do
      for _, id in ipairs(g.skillMinion and wanted or {}) do
        local a, c = data.spectres[g.skillMinion], data.spectres[id]
        if a and c and g.skillMinion ~= id and a.name == c.name and a.spectreReservation == c.spectreReservation and a.companionReservation == c.companionReservation then
          g.skillMinion, g.skillMinionCalcs = id, id
          local l = tostring(g.gemId):match("SummonBeast$") and b.beastList or b.spectreList
          if not isValueInArray(l, id) then table.insert(l, id) end
        end
      end
    end
  end
end

-- "Target: Cadigan's Forge" has four options of one name, told apart by the skill each gives, and the calculator took the first
-- (Leylines) for everybody. The skill is in what the passive says, or among the character's skills (26 Dec 2026).
local function rightOption(char, tree)
  for id, o in pairs(char.passives.skill_overrides) do
    local node, name = tree and tree.nodes[tonumber(id)], type(o) == "table" and o.name
    local same = {}
    for _, q in ipairs(node and node.isMultipleChoiceVariant and node.options or {}) do if q.dn == name then same[#same + 1] = q end end
    if #same > 1 then
      local own, held, first = table.concat(type(o.stats) == "table" and o.stats or {}, "\n"):lower(), {}, nil
      for _, g in ipairs(char.skills) do held[tostring(g.typeLine):lower()] = true end
      for _, q in ipairs(same) do
        local gives = table.concat(q.sd or q.stats or {}, "\n"):match("Grants Skill: ([^\n]+)")
        first = first or gives
        if gives and (own:find(gives:lower(), 1, true) or held[gives:lower()]) then o.ourOption = q.effectId break end
      end
      if not o.ourOption and first then importLeft[#importLeft + 1] = "which skill " .. name .. " gives (counted as " .. first .. ")" end
    end
  end
end

function engImportCharacter(text, noSwap)
  importLeft = {}
  local json = require("dkjson")
  local char = json.decode(text)
  if type(char) ~= "table" then error("GGG's answer could not be read") end
  char = char.character or char
  if type(char.passives) ~= "table" then error("GGG's answer has no passive tree") end
  whole(char)
  open(char.name or "character")
  local b = build()
  if not b or not b.importTab then error("the build did not open") end
  local it = b.importTab
  local known = b.latestTree
  local monsters = {}
  for _, g in ipairs(char.skills) do monsters[#monsters + 1] = theMonster(g) end
  rightOption(char, known)
  if not (char.class and (known.classNameMap[char.class] or known.ascendNameMap[char.class] or (known.internalAscendNameMap or {})[char.class])) then
    error("the calculator does not know the class \"" .. tostring(char.class or "?") .. "\" yet", 0)
  end
  it.controls.charImportItemsIgnoreWeaponSwap.state = noSwap == "1"
  local main = mainObject.main
  local shown = main.OpenMessagePopup
  main.OpenMessagePopup = function(_, title, msg)
    if title == "Unrecognised Gems" then for l in tostring(msg):gsub("^[^\n]*\n", "", 1):gmatch("[^\n]+") do importLeft[#importLeft + 1] = l end end
  end
  local ok, err = pcall(function()
    it:ImportPassiveTreeAndJewels(char)
    questRewardsFromPassives(b, char.passives.hashes)
    it:ImportItemsAndSkills(char)
    setMonsters(b, monsters)
    b.buildFlag = true
    frame()
  end)
  main.OpenMessagePopup = shown
  if not ok then error(err, 0) end
  for _, l in ipairs({ char.equipment, char.jewels }) do
    for _, i in ipairs(l) do
      if i.id and i.inventoryId ~= "Chakra" and not (noSwap == "1" and tostring(i.inventoryId):match("^%a+[23]$") and not tostring(i.inventoryId):match("^Ring")) then
        local got = false
        for _, have in pairs(b.itemsTab.items) do if have.uniqueID == i.id then got = true end end
        if not got then importLeft[#importLeft + 1] = (i.name ~= "" and i.name .. ", " or "") .. i.typeLine end
      end
    end
  end
  -- a jewel in an item's own socket: one the calculator does not wear there (a Time-Lost one, not identified, a unique) went
  -- without a word (26 Dec 2026)
  for _, i in ipairs(char.equipment or {}) do
    for _, j in ipairs(i.socketedItems or {}) do
      local base = tostring(j.baseType or j.typeLine)
      if base:match("Diamond$") or base:match("Emerald$") or base:match("Ruby$") or base:match("Sapphire$") or base:match("Jewel$") then
        local worn = false
        for _, s in pairs(b.itemsTab.slots) do
          local have = s.selItemId and s.selItemId ~= 0 and b.itemsTab.items[s.selItemId]
          if have and j.id and have.uniqueID == j.id then worn = true end
        end
        if not worn then importLeft[#importLeft + 1] = ((j.name or "") ~= "" and j.name .. ", " or "") .. tostring(j.typeLine or base) .. " (in " .. ((i.name or "") ~= "" and i.name or tostring(i.typeLine)) .. ")" end
      end
    end
  end
  return b:SaveDB("character")
end

function questRewardsFromPassives(b, hashes)
  b = b or build()
  if type(hashes) ~= "table" then return end
  local f = io.open(ENG_DIR .. "/../quest_rewards.json", "rb")
  if not f then return end
  local doc = require("dkjson").decode(f:read("*a")); f:close()
  local known = doc and doc.passives or {}
  local lines, dropped = {}, false
  for _, h in ipairs(hashes) do
    local q = known[tostring(h)]
    if q then
      for _, l in ipairs(q.lines or {}) do lines[#lines + 1] = l end
      local node = b.spec and b.spec.allocNodes[tonumber(h)]
      if node then b.spec:DeallocSingleNode(node); dropped = true end
    end
  end
  if dropped then b.spec:BuildAllDependsAndPaths() end
  local held, ask = {}, {}
  for _, h in ipairs(hashes) do held[tostring(h)] = true end
  for flag, c in pairs(doc.choices or {}) do
    local known_, opts = false, {}
    for _, o in ipairs(c.options) do
      if held[o] then known_ = true end
      opts[#opts + 1] = known[o].name .. " = " .. table.concat(known[o].lines, "; ")
    end
    if held[flag] and not known_ then ask[#ask + 1] = c.name .. " :: " .. table.concat(opts, " || ") end
  end
  table.sort(ask)
  local cfg = b.configTab
  local set = cfg.configSets[cfg.activeConfigSetId]
  questSettingsOff(set)
  set.customModsList = set.customModsList or {}
  for i = #set.customModsList, 1, -1 do
    if set.customModsList[i].title:match("^Quest rewards") then table.remove(set.customModsList, i) end
  end
  if #lines > 0 then table.insert(set.customModsList, { title = "Quest rewards", enabled = true, text = table.concat(lines, "\n") }) end
  if #ask > 0 then table.insert(set.customModsList, { title = "Quest rewards to pick", enabled = false, text = table.concat(ask, "\n") }) end
  cfg:BuildModList()
  b.buildFlag = true
end

-- a calculation's numbers as "key\tvalue" lines: its own, the minion's, and each skill's damage
local function numberLines(out, lines)
  for k, v in pairs(out) do
    local t = type(v)
    if t == "number" then
      if v == v and v ~= math.huge and v ~= -math.huge then lines[#lines + 1] = k .. "\t" .. string.format("%.6g", v) end
    elseif t == "string" or t == "boolean" then
      lines[#lines + 1] = k .. "\t" .. tostring(v)
    end
  end
  if type(out.Minion) == "table" then
    for k, v in pairs(out.Minion) do
      if type(v) == "number" and v == v and v ~= math.huge and v ~= -math.huge then lines[#lines + 1] = "Minion." .. k .. "\t" .. string.format("%.6g", v) end
    end
  end
  -- what the damage beside the Skills is made of; and an effective health without end, which is no number and was left out without a word
  -- (every Hit blocked or avoided, 27 Dec 2026)
  for k, v in pairs(type(out.OurSideParts) == "table" and out.OurSideParts or {}) do
    if v > 0 then lines[#lines + 1] = "OurSide" .. k:gsub("^%l", string.upper) .. "\t" .. string.format("%.6g", v) end
  end
  if out.TotalEHP and (out.TotalEHP ~= out.TotalEHP or out.TotalEHP == math.huge) then lines[#lines + 1] = "OurEndless\ttrue" end
  if type(out.SkillDPS) == "table" then
    for i, s in ipairs(out.SkillDPS) do
      lines[#lines + 1] = "_skilldps" .. i .. "\t" .. tostring(s.name) .. "|" .. string.format("%.6g", (s.dps or 0) * (s.count or 1))
      -- which skill of the list did it: a guide can list one twice, and the page opened on the weaker copy (27 Dec 2026)
      local b = build()
      for n, g in ipairs(s.ourGroup and b and b.skillsTab.socketGroupList or {}) do if g == s.ourGroup then lines[#lines + 1] = "_skillgroup" .. i .. "\t" .. n end end
    end
  end
  return lines
end

local otherSpirit      -- (below, with the build's whole answer)
-- (the same skills at the same levels, going out and coming in: the skill that keeps running is the right one. "Which line to reforge?" and
-- Compare worked the whole build out once for each line of a wand, a staff or a belt with a skill on it: 28 Dec 2026)
local function sameGrants(x, y)
  local a, b = x and x.grantedSkills or {}, y and y.grantedSkills or {}
  if #a ~= #b then return false end
  for i, s in ipairs(a) do
    for _, k in ipairs({ "skillId", "level", "noSupports", "noReservation", "triggered", "triggerChance", "useDefaultCurseStats" }) do if s[k] ~= b[i][k] then return false end end
  end
  return true
end
-- (one that breaks off half way leaves a skill of the loaded build on another of its parts, and every item tried after it was measured by
-- that: the build is loaded again first, 28 Dec 2026)
local function swapItem(slot, raw)
  local b = build()
  local item = new("Item"):Item(raw)      -- 0.25 (1.0) makes an item in two steps, as its Items tab does
  if not item.base then return "_full\t1" end
  local tab = b.itemsTab
  local old = tab.slots[slot] and tab.items[tab.slots[slot].selItemId]
  local off = slot:match("^Weapon 1") and tab.slots[(slot:gsub("^Weapon 1", "Weapon 2"))]
  local whole = not sameGrants(item, old)      -- (what is held beside it stays, or the whole way is asked below)
  -- A main hand: what is held beside it stays or goes by the calculator's own rule (ItemsTab IsItemValidForSlot, which
  -- knows Giant's Blood and the like). "_drop" names the off hand that goes: the whole calculation leaves it out, and the
  -- page says so. An off hand that breaks the rule already (a guide's own pair) is left as it is.
  -- The quick way is not asked where it goes wrong: with a weapon that is not one-handed by its list of weapon types (which
  -- has no sceptres) it takes every off hand off, the other weapon set's too (CalcSetup.lua overrideTwoHand; 23 Dec 2026:
  -- with every build's own weapon tried in its own place, 47 came out wrong, up to all the damage gone).
  -- An off hand that cannot be held beside the main hand does nothing: a shield tried beside a staff was "Wear it: the slot is empty"
  -- with its numbers counted (26 Dec 2026). The same rule.
  local mainSlot = slot:match("^Weapon 2") and tab.slots[(slot:gsub("^Weapon 2", "Weapon 1"))]
  local held = mainSlot and tab.items[mainSlot.selItemId]
  if held and not tab:IsItemValidForSlot(item, slot) then
    return "_error\tIt cannot be held beside your " .. StripEscapes(tostring(held.title ~= "Planned item" and held.title or held.baseName)):gsub("[\t\n]", " ") .. ", so it would do nothing. Try it with another weapon in your main hand"
  end
  if slot:match("^Weapon 1") then
    local offSlot = slot:gsub("^Weapon 1", "Weapon 2")
    local beside = tab.slots[offSlot] and tab.items[tab.slots[offSlot].selItemId]
    if beside and tab:IsItemValidForSlot(beside, offSlot) then
      local id = -1                      -- the new item, put in the main hand only for the question
      tab.items[id] = item
      local stays = tab:IsItemValidForSlot(beside, offSlot, setmetatable({ [slot] = { selItemId = id } }, { __index = tab.activeItemSet }))
      tab.items[id] = nil
      if not stays then return "_full\t1\n_drop\t" .. offSlot end
    end
    if not (data.weaponTypeInfo[item.base.type] or {}).oneHand then
      for name, s in pairs(tab.slots) do
        if type(name) == "string" and name:match("^Weapon 2") and tab.items[s.selItemId] then return "_full\t1" end
      end
    end
  end
  -- nor when the quick way sees the character as worn now otherwise than the whole one does (a Gemling with several Spear
  -- Throws: 46,272 against 55,855, so every item looked 17% worse, 23 Dec 2026)
  local quick, was = b.calcsTab:GetMiscCalculator()
  local now = b.calcsTab.mainOutput or {}
  for _, k in ipairs({ "FullDPS", "TotalDPS", "Life" }) do
    local x, y = was and tonumber(was[k]) or 0, tonumber(now[k]) or 0
    if math.abs(x - y) > 0.001 * math.max(math.abs(x), math.abs(y), 1) then whole = true end
  end
  if whole then return "_full\t1" end
  local out = quick({ repSlotName = slot, repItem = item }, true)
  -- strongest skill first, as its sidebar sorts the list (Build.lua) and so the whole calculation's list reads
  if type(out.SkillDPS) == "table" then
    table.sort(out.SkillDPS, function(a, c) return (a.dps or 0) * (a.count or 1) > (c.dps or 0) * (c.count or 1) end)
  end
  local lines = numberLines(out, {})
  -- a build with no skill in its Full DPS list leaves this out here, where the whole calculation writes 0
  if out.FullDPS == nil then lines[#lines + 1] = "FullDPS\t0" end
  -- (its name, as the whole answer has it: the page finds its minions' number by it)
  local main = b.calcsTab.mainEnv and b.calcsTab.mainEnv.player.mainSkill
  if main and main.activeEffect then
    lines[#lines + 1] = "_mainSkill\t" .. tostring(main.activeEffect.grantedEffect.name)
    local src = main.activeEffect.srcInstance
    if src and src.ourCommand then lines[#lines + 1] = "_command\t" .. src.ourCommand end
  end
  if item.ourUnsure then lines[#lines + 1] = "_baseTwins\t" .. item.ourUnsure end      -- (what a base's or a unique's name alone does not settle, 28 Dec 2026)
  otherSpirit(b, out, lines, { repSlotName = slot, repItem = item })      -- the other weapon set's Spirit with it worn (25 Dec 2026)
  return table.concat(lines, "\n")
end
function engSwapItem(slot, raw)
  if broke and sent then engLoadXML(sent[1], sent[2]) end
  broke = true
  local out = swapItem(slot, raw)
  broke = nil
  return out
end

-- the loaded build as the calculator's XML (as the character import returns it), for checks
function engSaveXML() return build():SaveDB("character") end

-- the loaded build for Export: the calculator's own save (what its Generate button packs), opening on the tree
function engExportXML()
  local b = build()
  local was = b.viewMode
  b.viewMode = "TREE"
  questBoxesIntoLines(b)
  -- written as the calculator itself has them, and put back after (28 Dec 2026): the line of an item's base among its implicits, or "26% increased
  -- Explicit Resistance Modifier magnitudes" raises it too; and a plain attack the build lists as a row of its own, or two of them come back as one
  local undo = {}
  for _, it in pairs(b.itemsTab.items) do
    local own = it.base and it.base.implicit and "\n" .. it.base.implicit:lower() .. "\n"
    for k = own and #(it.explicitModLines or {}) or 0, 1, -1 do
      local l = it.explicitModLines[k]
      if l.line and own:find("\n" .. l.line:lower() .. "\n", 1, true) then
        table.remove(it.explicitModLines, k)
        table.insert(it.implicitModLines, 1, l)
        undo[#undo + 1] = function() table.remove(it.implicitModLines, 1) table.insert(it.explicitModLines, k, l) end
      end
    end
  end
  for _, g in ipairs(b.skillsTab.socketGroupList or {}) do
    if g.ourTaken and g.source == "Default Attack" then
      local slot = g.slot
      g.source, g.slot = nil, nil
      undo[#undo + 1] = function() g.source, g.slot = "Default Attack", slot end
    end
  end
  for _, g in ipairs(b.skillsTab.socketGroupList or {}) do      -- a minion's Command that is shown beside the total: in the code it was the minion's own skill
    for _, src in ipairs(g.gemList) do
      if src.ourOwnSkill then
        local had = {}
        for _, k in ipairs(PICK) do had[k] = src[k] end
        src[PICK[1]], src[PICK[2]], src[PICK[3]], src[PICK[4]] = src.ourOwnSkill, src.ourOwnSkill, nil, nil
        undo[#undo + 1] = function() for _, k in ipairs(PICK) do src[k] = had[k] end end
      end
    end
  end
  local ok, xml = pcall(b.SaveDB, b, "code")
  for k = #undo, 1, -1 do undo[k]() end
  b.viewMode = was
  if not ok then error(xml, 0) end
  return xml
end

-- Spirit is counted for one weapon set, the main skill's, and only the gems that run in it hold any: a step with its Spirit
-- gems on the other set read "100 of 100 left" and was 10 short there (25 Dec 2026: 33 endgame steps, and 14 of our support
-- ranks were picked by it). The set with the least left, worked out the quick way with that set in hand: "set|left|total".
-- with: an item worn in place of a slot's own (engSwapItem).
function otherSpirit(b, out, lines, with)
  local env = b.calcsTab.mainEnv
  if not (env and env.weaponSet and out.SpiritUnreserved) then return end
  local calcFunc, least
  for i, g in ipairs(b.skillsTab.socketGroupList or {}) do
    local w, holds = b.skillsTab:GetSocketGroupWeaponSet(g), false
    for _, gem in ipairs(g.enabled and w ~= env.weaponSet and w and g.gemList or {}) do
      local ge = gem.enabled and gem.gemData and gem.gemData.grantedEffect
      if ge and not ge.support and ge.skillTypes and ge.skillTypes[SkillType.HasReservation] then holds = true end
    end
    if holds and not (least and least[w]) then
      calcFunc = calcFunc or b.calcsTab:GetMiscCalculator()
      local over = { weaponSet = w, mainSocketGroup = i, ourSet = false }      -- (each gem in the set the build shows it in)
      for k, v in pairs(with or {}) do over[k] = v end
      local ok, o = pcall(calcFunc, over, false)
      least = least or {}; least[w] = true
      if ok and o and o.SpiritUnreserved and (not least.left or o.SpiritUnreserved < least.left) then least.set, least.left, least.total = w, o.SpiritUnreserved, o.Spirit or 0 end
    end
  end
  if least and least.left then
    lines[#lines + 1] = string.format("SpiritUnreservedOther\t%.6g", least.left)
    lines[#lines + 1] = string.format("SpiritOther\t%.6g", least.total)
    lines[#lines + 1] = "_spiritSet\t" .. tostring(least.set)
  end
end

-- every number and text the calculation gives for the build's main skill, as "key\tvalue" lines
-- What the worn items, jewels and taken passives say that no number here has: lines the calculator cannot read, and those read into
-- something its maths has nothing for. "item|line" with ;; between them (26 Dec 2026: Forgotten Warden, The Brass Dome, 98 lines of
-- runes: nobody was told). Not the item's own small print: sockets, corruption, names of things rolled.
local SMALL_PRINT = { "%(hidden%)$", "^%d+ random ", "^four random ", "^a random .*modifier", "^a random .*prefix", "^a random .*suffix", "^random stat", "random .*affinity", "random socketable", "^list of mods$", "^grants$", "^grants skill", "^historic$", "^packleader$", "^bejewelled$", "^feral$", "^wayfarer$", "^virtuous$",
  "^extra blood$", "^extra gore$", "custom desecrated", "^has %d+ .*sockets?", "maximum quality", "^limited to", "^only affects passives in", "^can allocate passive", "^can roll ", "^can have %d+ additional",
  "^remembering ", "^passives in radius are conquered", "^reflects opposite ring$", "^this item gains bonuses", "^desecration makes", "^can be modified while", "^corrupting will", "^upgrades a socketed",
  "^transforms all", "^when socketed", "^destroys all augment", "increased desecrated modifier magnitudes", "^requires ", "^cannot be used more than", "^can only be wielded", "experience gained", "rarity of items found",
  "movement speed bonus from sprinting", "^corrupted$", "^mirrored$", "^twice corrupted$", "^sanctified$", "^possessed by", "allocates ", "light radius", "movement speed while sprinting", "^this item can be anointed", "^inflicts? .+ on knock" }
-- whyNone, filled beside it: the lines proven to change no number here, each with why (ourNoNumber: tools/eng_words/items2.lua,
-- data/no_number.json): { of, line, why } (27 Dec 2026)
local whyNot, whyNone = {}, {}
local function noNumber(line, list)
  local why = ourNumberless and ourNumberless(line)
  if why then return why end
  local marked = false
  for _, m in ipairs(type(list) == "table" and list or {}) do if m.name == "OurNoNumber" then marked = true end end
  if not marked then return nil end
  -- (as it may stand there: over two lines, for a Bonded rune, or with the range it can roll)
  local low = StripEscapes(tostring(line)):lower():gsub("%s+", " "):gsub("^bonded: ", ""):gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "9")
  if whyNot[low] == nil then
    whyNot[low] = "it changes none of the numbers here"
    local by
    for name, reason in pairs(ourNoNumber or {}) do
      local p = name
      -- (as rules.lua "ours" reads them: one second, two seconds)
      if p:sub(1, 1) == "^" then for _, w in ipairs({ "second", "metre", "time", "charge" }) do p = p:gsub(w .. "s([ ,$:])", w .. "s?%1") end end
      if p:sub(1, 1) == "^" and (not by or name < by) and low:match(p) then by, whyNot[low] = name, reason end      -- (two that fit: always the same one)
    end
  end
  return whyNot[low]
end
local function unreadLines(b, env)
  local out, seen, count = {}, {}, 0
  whyNone = {}
  -- "Minions deal 15% increased Damage with Command Skills": the numbers are of what a minion does by itself, unless its Command is the one picked
  local commanded
  local function commands()
    if commanded == nil then
      commanded = false
      for _, s in ipairs(env and env.player and env.player.activeSkillList or {}) do
        local m = s.minion and s.minion.mainSkill
        if s.skillModList and s.skillModList:Flag(nil, "Condition:CommandableSkill") or m and m.skillModList and m.skillModList:Flag(nil, "Condition:CommandableSkill") then commanded = true end
      end
    end
    return commanded
  end
  local function forCommand(m)
    for _, t in ipairs(m) do if type(t) == "table" and t.type == "Condition" and t.var == "CommandableSkill" and not t.neg then return true end end
    return false
  end
  -- (a Bonded rune's "Minions have 30% increased Cooldown Recovery Rate for Command Skills" is on every sceptre with it: a build without a Minion
  -- that has a Command was told that its numbers leave something out, 22 of 300 builds, 28 Dec 2026)
  local able
  local function noCommand(list)
    if type(list) ~= "table" or #list == 0 then return nil end
    for _, m in ipairs(list) do if not forCommand(type(m.value) == "table" and type(m.value.mod) == "table" and m.value.mod or m) then return nil end end
    if able == nil then
      able = false
      for _, s in ipairs(env and env.player and env.player.activeSkillList or {}) do
        for _, m in ipairs(s.minion and s.minion.activeSkillList or {}) do if m.skillModList and m.skillModList:Flag(nil, "Condition:CommandableSkill") then able = true end end
      end
    end
    return not able and "only for Minions with a Command Skill, and you have none" or nil
  end
  local function told(line, extra, list)
    if noCommand(list) then return false end
    if ourNumberless and ourNumberless(line) then return false end      -- (data/no_number.json: it can change no number)
    local low = tostring(line):lower():gsub("^•%s*", "")
    if not low:match("%a") then return false end
    for _, p in ipairs(SMALL_PRINT) do if low:match(p) then return false end end
    if list == nil or type(extra) == "string" and extra:match("%S") then return true end
    if type(list) ~= "table" or #list == 0 then return false end
    -- (a line for minions, enemies or allies holds the thing itself inside)
    for _, m in ipairs(list) do
      local it = type(m.value) == "table" and type(m.value.mod) == "table" and m.value.mod or m
      if not (ourNoMaths or {})[it.name] and not (forCommand(it) and not commands()) then return false end
    end
    return true
  end
  local function add(name, line, why)
    line = StripEscapes(tostring(line)):gsub("[\t\n;|]", " ")
    local k = name .. "|" .. line
    if seen[k] then return end
    seen[k] = true
    why = why or noNumber(line)
    -- (what may go on an item is its small print: "Can roll Marksman modifiers", "Raven-Touched")
    if why then if not why:find("^what may go ") then whyNone[#whyNone + 1] = { of = name, line = line, why = why } end return end
    out[#out + 1] = { name, line }
  end
  -- lines: { text, not counted }. A sentence over several lines is said whole, whichever of them is not counted ("while equipped, and",
  -- "spending a total of", "also be Boosted by Blood Ground" stood alone; 27 Dec 2026); a heading goes with what is under it
  local function sentences(name, lines)
    local at, n = 1, #lines
    while at <= n do
      local to = at
      local function on(l) return l:match("[,%s]and$") or l:match(" of$") or l:match(" can$") or l:match(" an?$") or l:match(",$") or l:match(":$") end
      while to < n and (on(lines[to][1]) or lines[to][2] and lines[to + 1][1]:match("^%s*%l")) do to = to + 1 end
      while to < n and lines[at][1]:match(":$") and lines[to + 1][1]:match("^•") do to = to + 1 end
      local bad, text, why, all = false, lines[at][1], nil, true
      for i = at, to do
        if lines[i][3] then why = why or lines[i][3] elseif not lines[i][1]:match(":$") then all = false end      -- (a part of it counts: nothing to say)
        bad = bad or lines[i][2] and not (i == at and to > at and lines[i][1]:match(":$"))
        if i > at then text = text .. (lines[i - 1][1]:match(":$") and " " or lines[i][1]:match("^•") and "; " or " ") .. lines[i][1]:gsub("^[•%s]+", ""):gsub("^Bonded: ", "") end
      end
      if bad then add(name, text) elseif why and all then add(name, text, why) end
      at = to + 1
    end
  end
  local worn = {}
  for _, i in pairs(env and env.player and env.player.itemList or {}) do worn[#worn + 1] = i end
  for c in pairs(env and env.charms or {}) do worn[#worn + 1] = c end
  for f in pairs(env and env.flasks or {}) do worn[#worn + 1] = f end
  for id in pairs(env and env.allocNodes or {}) do
    local slot = b.itemsTab.sockets and b.itemsTab.sockets[id]
    local j = slot and slot.selItemId and slot.selItemId ~= 0 and b.itemsTab.items[slot.selItemId]
    if j then worn[#worn + 1] = j end
  end
  -- (two of one name, a mace in each hand: by their number, or their lines changed places from one answer to the next, 27 Dec 2026)
  table.sort(worn, function(x, y) local a, c = tostring(x.name), tostring(y.name) if a == c then return (tonumber(x.id) or 0) < (tonumber(y.id) or 0) end return a < c end)
  for _, i in ipairs(worn) do
    -- (a guide's rare has no name of its own: "Planned item" said of six of them told nobody which)
    local name = StripEscapes(tostring(i.title and i.title ~= "Planned item" and i.title or i.baseName or i.name)):gsub("[\t\n;|]", " ")
    for _, k in ipairs({ "enchantModLines", "runeModLines", "implicitModLines", "explicitModLines" }) do
      local lines = {}
      for _, l in ipairs(i[k] or {}) do
        if not i.CheckModLineVariant or i:CheckModLineVariant(l) then lines[#lines + 1] = { StripEscapes(tostring(l.line)), (told(l.line, l.extra, l.modList)), noNumber(l.line, l.modList) or noCommand(l.modList) } end
      end
      sentences(name, lines)
    end
  end
  local ids = {}
  for id, n in pairs(env and env.allocNodes or {}) do if n.dn and n.mods and (n.type == "Notable" or n.type == "Keystone" or n.type == "Normal") then ids[#ids + 1] = id end end
  table.sort(ids)
  for _, id in ipairs(ids) do
    local n = env.allocNodes[id]
    local lines = {}
    for i, l in ipairs(n.sd or {}) do
      local m = n.mods[i]
      lines[i] = { l, m and (type(m.extra) == "string" or m.list and #m.list > 0) and told(l, m.extra, m.list), noNumber(l, m and m.list) or noCommand(m and m.list) }
    end
    sentences(n.dn, lines)
  end
  -- (every Notable around such a jewel is another one in the game, by the jewel's number: rolled when the number is given, tools/eng_words/timeless.lua)
  local turned = {}
  for _, id in ipairs(ids) do
    local n = env.allocNodes[id]
    local who = n.type == "Notable" and n.conqueredBy and (n.conqueredBy.conqueror.type == "abyss" and "Undying Hate" or "Heroic Tragedy")
    for _, x in ipairs(ourTurned or {}) do if x.id == id and x.into then who = nil end end      -- (its new one is chosen in the settings, and counted)
    if who and ourJewelNumber(env.spec, n.conqueredBy, n.conqueredSocket) then who = nil end
    if who then turned[who] = (turned[who] and turned[who] .. ", " or "") .. n.dn end
  end
  for who, names in pairs(turned) do add(who, "In the game these Notables have become others, and the jewel's number decides which. This one's number is not given: put your own jewel in, or choose in the settings what each has become. Until then they are counted as they were: " .. names) end
  -- what a gem of the shown skill says of damage, that neither the calculator nor our own words count (Living Lightning's, Echoing Cry's echoes)
  local main = env and env.player and env.player.mainSkill
  local effects = {}
  for _, e in ipairs(main and main.effectList or {}) do effects[#effects + 1] = e end
  -- (and the Command picked: Explosive Demise's "additional Fire damage equal to 8% of Minion's maximum Life")
  if main and main.minion and main.minion.mainSkill and main.activeEffect.srcInstance and main.activeEffect.srcInstance.ourCommand then effects[#effects + 1] = main.minion.mainSkill.activeEffect end
  for _, e in ipairs(effects) do
    local ge, counted, left, whole = e.grantedEffect, { ["spell_totem_damage_+%_final_per_power_charge_consumed"] = true }, {}, {} -- (that one is in OurTotemPowerCharges)
    for _, set in ipairs(ge and ge.statSets or {}) do
      local ok, stats = pcall(calcLib.buildSkillInstanceStats, e, ge, set)
      for st, v in pairs(ok and stats or {}) do
        local scope = set.statDescriptionScope or ""
        whole[scope] = whole[scope] or {}
        whole[scope][st] = v
        if set.statMap and set.statMap[st] ~= nil then counted[st] = true elseif v ~= 0 then left[st] = { v, set.statDescriptionScope } end
      end
    end
    -- (Bidding: for the Minion's Command Skill alone. Said while a Command that deals damage is there and another skill is shown, 27 Dec 2026)
    local shown = main.minion and main.minion.mainSkill
    if ge.support then
      local v = shown and not (shown.skillModList and shown.skillModList:Flag(nil, "Condition:CommandableSkill"))
      if v then v = false for _, c in ipairs((minionCommands(b))) do v = v or not c.own end end
      if shown and not v then counted["support_command_skill_damage_+%_final"] = true end
      for _, set in ipairs(v and ge.statSets or {}) do
        local st, scope = "support_command_skill_damage_+%_final", set.statDescriptionScope or ""
        if (whole[scope] or {})[st] then counted[st], left[st] = nil, { whole[scope][st], scope } end
      end
    end
    local byScope = {}
    for st, x in pairs(left) do if not counted[st] then byScope[x[2] or ""] = byScope[x[2] or ""] or {}; byScope[x[2] or ""][st] = x[1] end end
    for scope, stats in pairs(byScope) do
      local ok, said = pcall(data.describeStats, stats, scope)
      -- (a line half of which is counted reads "deal 0% more damage" here: Minion Pact's, and its damage was in the numbers, 27 Dec 2026)
      local both, all = pcall(data.describeStats, whole[scope] or {}, scope)
      local full = {}
      for _, l in ipairs(both and all or {}) do full[tostring(l)] = true end
      for _, l in ipairs(ok and said or {}) do
        local low = tostring(l):lower()
        local hit = low:find("damage", 1, true) or low:find("critical", 1, true) or low:find("magnitude", 1, true) or low:find(" echo", 1, true)
        -- (a support's own: more hits or more uses, whose cost in damage or speed is counted: Upheaval's fissures, Second Wind's uses, 27 Dec 2026)
        local more = ge.support and (low:find("additional fissure", 1, true) or low:find("additional projectile", 1, true) or low:find("additional trap", 1, true) or low:find("additional aftershock", 1, true)
          or low:find("skill speed", 1, true) or low:find("attack and cast speed", 1, true) or low:find("cooldown uses", 1, true) or low:find("performed twice", 1, true) or low:find("not remove charges", 1, true))
        if (not both or full[tostring(l)]) and (ge.support or not low:find("allies", 1, true)) and (hit or more) then add(tostring(ge.name), l) end
      end
    end
  end
  -- a support that adds a Skill of its own which deals damage, and that Skill stands at nothing (Frozen Spite's Ice Fragments, Bursting Plague:
  -- 20 of 73 such supports, 27 Dec 2026): its line about the trigger is said. One whose Skill counts is in Full DPS by its own name
  local counts, plain = {}, function(n) return (tostring(n or ""):gsub(" %(.-%)$", "")) end
  for _, x in ipairs(env and env.player and env.player.output and env.player.output.SkillDPS or {}) do if (x.dps or 0) > 0 then counts[plain(x.name)] = true end end
  for _, e in ipairs(main and main.effectList or {}) do
    local ge, gem = e.grantedEffect, e.gemData or e.srcInstance and e.srcInstance.gemData
    for _, new in ipairs(ge and ge.support and gem and gem.additionalGrantedEffects or {}) do
      local t = new.skillTypes or {}
      local name = plain(new.name)
      -- (damage over time is in the figures without its Skill's name; Living Lightning is counted, and needs Lightning Damage; Barbs are your Thorns)
      if not new.support and name ~= "" and not name:find("^Barbs") and not name:find("^Living ") and not counts[name]
        and (t[SkillType.Hit] or t[SkillType.DamageOverTime]) and not (t[SkillType.DamageOverTime] and counts["Full DoT DPS"])
        and not (name == "Burning Inscription" and env.modDB:Flag(nil, "Condition:OurOnInscription")) then      -- (its damage is the Ignite)
        local line
        for _, set in ipairs(ge.statSets or {}) do
          local ok, stats = pcall(calcLib.buildSkillInstanceStats, e, ge, set)
          local ok2, said = pcall(data.describeStats, ok and stats or {}, set.statDescriptionScope or "")
          for _, l in ipairs(ok2 and said or {}) do if not line and tostring(l):lower():find("trigger", 1, true) then line = tostring(l) end end
        end
        add(tostring(ge.name), (line and line .. " (" or "") .. "The damage of " .. name .. (line and ")" or ""))
      end
    end
  end
  -- (the calculator has no gem of this name; Break Endurance and Scattered Fragments, the other two of named_gems.json, promise no damage)
  for _, g in ipairs(main and main.socketGroup and main.socketGroup.gemList or {}) do
    if g.enabled and not g.gemData and g.nameSpec == "Toxic Residue" then add(g.nameSpec, "Projectiles that have passed through gas clouds created by Supported Skills Poison on Hit, with 15% more Magnitude") end
  end
  for i, x in ipairs(out) do out[i] = x[1] .. "|" .. x[2] end
  return table.concat(out, ";;")
end

-- Skills whose damage counts as nothing in Full DPS though the gem says they deal some: a Herald's explosion needs a kill, an Ice Crystal has
-- to be broken. "name|part, part" with ;; between them. And the Minions with skills in their sockets: "name|1" when those are worked out as the
-- player's own, "name|0" when they are not counted, as a Spirit Vessel's without a Talisman in the player's hand (27 Dec 2026)
local function silentSkills(b, env)
  local dps, out, asYou, seen, told = {}, {}, {}, {}, {}
  local function bare(name) return (tostring(name):gsub(" %(%a+%)$", "")) end       -- (Living Bolt: the Attack or the Spell one fires, not both)
  for _, s in ipairs(b.calcsTab.mainOutput and b.calcsTab.mainOutput.SkillDPS or {}) do dps[bare(s.name)] = (dps[bare(s.name)] or 0) + (s.dps or 0) * (s.count or 1) end
  for _, s in ipairs(env and env.player and env.player.activeSkillList or {}) do
    local ge, g = s.activeEffect.grantedEffect, s.socketGroup
    if g and g.enabled and g.includeInFullDPS and not seen[ge.id] then
      seen[ge.id] = true
      if ourMinionSockets and ourMinionSockets[ge.id] then
        local any, counted = false, false
        for _, o in ipairs(env.player.activeSkillList) do
          local oge = o.activeEffect.grantedEffect
          if o ~= s and o.socketGroup == g and not o.skillTypes[SkillType.Triggered] then any, counted = true, counted or (dps[bare(oge.name)] or 0) > 0 end
        end
        if any then asYou[#asYou + 1] = tostring(ge.name) .. "|" .. (counted and "1" or "0") end
      end
      local disabled = s.disableReason or s.skillFlags and s.skillFlags.disable
      local needs = ourNeeds and ourNeeds[ge.id]
      if (dps[bare(ge.name)] or 0) == 0 and not told[bare(ge.name)] and (not s.minion or needs) and not disabled and not (needs == 2 and dps["Full DoT DPS"]) then
        local parts = needs and not (needs == 2 and dps["Best Gas Cloud DPS"]) and { bare(ge.name) } or {}
        for _, set in ipairs(ge.statSets or {}) do
          local deals, none = set.baseFlags and set.baseFlags.attack and #(set.levels or {}) > 0, false
          for _, list in ipairs({ set.stats or {}, set.constantStats or {} }) do
            for _, st in ipairs(list) do
              local n = type(st) == "table" and st[1] or st
              if n == "base_deal_no_damage" or n == "display_statset_no_hit_damage" or n == "skill_chill_magnitude_is_aura_magnitude" then none = true
              elseif n:find("minimum_base_%a+_damage") or not dps["Full DoT DPS"] and n:find("damage_to_deal_per_minute") or n:find("hand_weapon_minimum") or n:find("overkill_damage_as") then deals = true end
            end
          end
          local label = tostring(set.label or "")
          -- (a part that only Chills or Ignites "as though dealing" its damage, and Flame Wall's, which is the Projectiles' own)
          if ge.id == "BitterDeadPlayer" and label == "Core" or ge.id == "FlameWallPlayer" or ge.id == "FlamewalkerPlayer" and env.modDB:Flag(nil, "Condition:OurFlamewalked") then none = true end
          if deals and not none and not (set.baseFlags and set.baseFlags.fakeHit) then
            parts[#parts + 1] = (label == "" or label:find("[%[%(]")) and bare(ge.name) or label
          end
        end
        if #parts > 0 then told[bare(ge.name)] = true; out[#out + 1] = bare(ge.name) .. "|" .. table.concat(parts, ", ") end
      end
    end
  end
  return table.concat(out, ";;"), table.concat(asYou, ";;")
end

-- On opening a build the calculator takes it that the passive which allows an odd pair is there (Giant's Blood, Instruments of Power, Lord
-- of the Wilds, Arcane Archery) and never looks again: a focus beside a staff, or a shield beside a two-handed mace, counted for everybody
-- (26 Dec 2026). Asked again here, now that the passives are known; the page names what is not worn. Only for the numbers, not for Export.
local function handsOnly(b)
  local tab, env = b.itemsTab, b.calcsTab.mainEnv
  local slot = env and ({ "Weapon 2", "Weapon 2 Swap", "Weapon 2 Set 3" })[env.weaponSet or 1]
  local s = slot and tab.slots[slot]
  local off = s and s.selItemId and s.selItemId ~= 0 and tab.items[s.selItemId]
  if off and not tab:IsItemValidForSlot(off, slot) then
    s:SetSelItemId(0)
    b.buildFlag = true
    fresh()
    frame()
  end
end

-- What each worn flask and charm does: how much, how fast, for how long, and how often (27 Dec 2026: 640 builds have lines for it that no figure
-- showed). the calculator works it out for its item tooltip only (Classes/ItemsTab.lua AddItemTooltip); the same sums here. One line each,
-- "_flask1", "_flask2", "_charm1".. = JSON, only the keys that apply:
--   name; constant (true: it cannot be used, its effect is always on); off (true: past the belt's Charm slots, or Charms cannot be used)
--   flask: life / mana / es / ward = all it recovers, lifeNow / manaNow / esNow = the part at once, seconds = how long the rest takes,
--          lifeLater = more after that, up to 10 seconds from use, unless your Life is full
--   charm: seconds = how long its effect lasts
--   both:  used = charges a use takes, max = the most it holds, uses = uses in a full one, gain = % more or less charges from kills (0 left out),
--          perSecond = charges it gains by itself, back = seconds until one use is back from those alone, free = % chance a use costs nothing
--          when = what uses it ("you become Poisoned"), also = what else it does, a list of short sentences with the numbers worked out
--          (tools/eng_words/flasks.lua, ourBottleWords), lifeOver / manaOver = how high its recovery can take you above the maximum
local function flaskLines(b, env, out, lines)
  local json, db = require("dkjson"), env and env.modDB
  if not db then return end
  local function sum(kind, ...) return db:Sum(kind, nil, ...) end
  local function short(v) return tonumber(string.format("%.4g", v)) end
  local function whole(v) return math.floor(v + 0.5) end
  local rows = {}
  for _, kind in ipairs({ "Flask", "Charm" }) do
    for n = 1, kind == "Flask" and 2 or 6 do
      local s = b.itemsTab.slots[kind .. " " .. n]
      local item = s and s.selItemId and s.selItemId ~= 0 and b.itemsTab.items[s.selItemId]
      local base = item and item.base and item.base[kind:lower()]
      local d = base and item[kind:lower() .. "Data"]
      if d and d.duration then
        local e = { name = StripEscapes(tostring(item.title and item.title ~= "Planned item" and item.title or item.baseName)) }
        local function which(stat) return sum("INC", kind .. stat) + (base.life and sum("INC", "LifeFlask" .. stat) or 0) + (base.mana and sum("INC", "ManaFlask" .. stat) or 0) end
        local dur, raw = 1 + sum("INC", kind .. "Duration") / 100, {}      -- (raw: what it applies, before your Recovery rate)
        if kind == "Charm" then
          if item.corrupted then dur = dur + sum("INC", "OurCorruptedCharmDuration") / 100 end
          e.seconds = short(d.duration * dur)
          if db:Flag(nil, "CannotUseCharms") or n > (out.CharmLimit or 6) then e.off = true end
        else
          local effect = 1 + ((d.effectInc or 0) + db:Sum("INC", { actor = "player" }, "FlaskEffect")) / 100
          for _, r in ipairs({ "Life", "Mana" }) do
            local amount = base[r:lower()] and d[r:lower() .. "Base"]
            if amount then
              local inc = sum("INC", "Flask" .. r .. "Recovery")
              if r == "Mana" and db:Flag(nil, "OurManaRegenForFlasks") then inc = inc + sum("INC", "ManaRegen") end
              amount = amount * (1 + inc / 100) * db:More(nil, "Flask" .. r .. "Recovery") * effect
              local now = r == "Life" and db:Flag(nil, "OurLifeFlaskNotInstant") and 0 or math.min((d.instantPerc or 0) + sum("BASE", "FlaskInstantRecovery", r .. "FlaskInstantRecovery"), 100) / 100
              local slow = amount * (1 - now) * dur
              raw[r] = amount * now + slow
              local seconds = d.duration * dur / (1 + sum("INC", "FlaskRecoveryRate") / 100) / (1 + sum("INC", "Flask" .. r .. "RecoveryRate") / 100)
              local function put(key, rate)
                e[key] = whole(amount * now + slow * rate)
                if now > 0 then e[key .. "Now"] = whole(amount * now) end
              end
              if not db:Flag(nil, r .. "FlaskDoesNotApply") then put(r:lower(), out[r .. "RecoveryRateMod"] or 1) end
              if db:Flag(nil, r .. "FlaskAppliesToEnergyShield") then put("es", out.EnergyShieldRecoveryRateMod or 1) end
              if r == "Mana" and db:Flag(nil, "ManaFlaskAppliesToLife") and slow > 0 then e.life = whole(slow * (out.LifeRecoveryRateMod or 1)) end
              -- (Spring Well, Wellspring: a share of it for the other one, 27 Dec 2026)
              local other = r == "Life" and "Mana" or "Life"
              local share = sum("BASE", "Our" .. r .. "FlaskTo" .. other) / 100
              if share > 0 then e[other:lower()] = (e[other:lower()] or 0) + whole((amount * now + slow * (out[other .. "RecoveryRateMod"] or 1)) * share) end
              if r == "Life" and sum("BASE", "LifeFlaskRecoveryAppliesToWard") > 0 then e.ward = whole((amount * now + slow) * sum("BASE", "LifeFlaskRecoveryAppliesToWard") / 100) end
              if now < 1 then e.seconds = short(seconds) end
              if r == "Life" and (d.lifeAdditional or 0) > 0 and e.life then e.lifeLater = whole(d.lifeAdditional / 100 * d.lifeTotal * (out.LifeRecoveryRateMod or 1)) end
            end
          end
        end
        for _, l in ipairs(item.explicitModLines or {}) do if tostring(l.line):lower():find("cannot be used but applies its effect constantly", 1, true) then e.constant = true end end
        if kind == "Flask" and base.life and item.rarity ~= "UNIQUE" and db:Flag(nil, "OurLifeFlasksConstant") then e.constant = true end
        if not e.constant and not e.off then
          local used = math.floor(d.chargesUsed * math.max(1 + which("ChargesUsed") / 100, 0))
          if kind == "Charm" and db:Flag(nil, "CharmsUseNoCharges") then used = 0 end
          e.used, e.max = used, math.floor(d.chargesMax)
          if used > 0 then e.uses = math.floor(e.max / used) end
          local gain = (d.gainMod or 1) * (1 + ((d.gainInc or 0) + which("ChargesGained")) / 100) * db:More(nil, kind .. "ChargesGained")
          if whole(gain * 100) ~= 100 then e.gain = whole(gain * 100 - 100) end
          local own = ((d.gainBase or 0) + sum("BASE", kind .. "ChargesGenerated") + (base.life and sum("BASE", "LifeFlaskChargesGenerated") or 0) + (base.mana and sum("BASE", "ManaFlaskChargesGenerated") or 0)) * gain
          if own > 0 then
            e.perSecond = short(own)
            if used > 0 then e.back = short(used / own) end
          end
          local free = math.min(sum("BASE", kind .. "ChanceNotConsumeCharges"), 100)
          if free > 0 then e.free = free end
        end
        rows[#rows + 1] = { kind = kind, n = n, e = e, base = base, item = item, own = ourOwn(item), raw = raw }
      end
    end
  end
  local ok, err = pcall(ourBottleWords, rows, env, out)
  if not ok then lines[#lines + 1] = "_flaskError\t" .. tostring(err) end
  for _, r in ipairs(rows) do lines[#lines + 1] = "_" .. r.kind:lower() .. r.n .. "\t" .. json.encode(r.e) end
end

-- What passives, gear and Charm Empowerments say that is no part of a hit or a pool (tools/eng_words/passives.lua, 27 Dec 2026), as JSON:
-- "_each" = [{when, gets: ["52 life", "-3 rage"..]}], "_totals" = [{label, text}], "_lasts" = [{label, seconds}]
local function passiveRows(b, env, out, lines)
  local json, main = require("dkjson"), env and env.player and env.player.mainSkill
  if not main then return end
  local list, cfg = main.skillModList, main.skillCfg
  local db = env.modDB
  local function short(v) return tonumber(string.format("%.4g", v)) end
  local function n(v) local s = formatNumSep(string.format("%d", math.floor(math.abs(v) + 0.5))) return v < 0 and "-" .. s or s end
  local pools = { ["life%"] = { out.Life, "life" }, ["mana%"] = { out.Mana, "mana" }, ["es%"] = { out.EnergyShield, "energy shield" }, ["less Corrupted Blood on you%"] = { out.Life, "less Corrupted Blood on you" } }
  -- (an Aftershock of a Molten Fissure: the Hit of Volcanic Fissure, for that Skill's less damage)
  local fissure = main.activeEffect.grantedEffect.name == "Volcanic Fissure" and (out.AverageHit or (out.MainHand or {}).AverageHit or 0) * list:More(cfg, "OurAftershockDamage") or 0
  local each, at = {}, {}
  for _, v in ipairs(db:List(nil, "OurEach")) do
    local pool, amount, name = pools[v.what], v.n, v.what
    if pool then amount, name = (pool[1] or 0) * v.n / 100, pool[2] end
    if v.what == "burn" then amount, name = ourBurn(env, (out.Life or 0) * v.n / 100), "Fire Damage a second to it" end
    if v.what == "aftershock" then amount, name = fissure, "damage from each Molten Fissure's Aftershock" end
    if v.per then amount = amount * (out[v.per] or 0) end
    if v.what == "mana%" and db:Flag(nil, "OurManaOnlyRegen") and amount > 0 then amount = 0 end
    if v.what == "rage" then name = "Rage" end
    local key = v.when .. "|" .. name .. "|" .. tostring(v.over)
    if at[key] then at[key].amount = at[key].amount + amount else at[key] = { when = v.when, name = name, amount = amount, over = v.over } each[#each + 1] = at[key] end
  end
  local moments, by = {}, {}
  for _, x in ipairs(each) do
    if math.floor(math.abs(x.amount) + 0.5) > 0 then
      if not by[x.when] then by[x.when] = { when = x.when, gets = {} } moments[#moments + 1] = by[x.when] end
      local g = by[x.when].gets
      g[#g + 1] = n(x.amount) .. " " .. x.name .. (x.over and " over " .. short(x.over) .. " second" .. (x.over == 1 and "" or "s") or "")
    end
  end
  table.sort(moments, function(x, y) return x.when < y.when end)
  if #moments > 0 then lines[#lines + 1] = "_each\t" .. json.encode(moments) end
  local totals = {}
  for _, t in ipairs(ourTotals or {}) do
    local v = list:Sum(t.kind or "BASE", cfg, t.name)
    for _, hand in ipairs({ "weapon1Cfg", "weapon2Cfg" }) do if main[hand] then v = math.max(v, list:Sum(t.kind or "BASE", main[hand], t.name)) end end      -- (said by the weapon itself)
    if t.unit == "%" and t.label:find("^Chance") then v = math.min(v, 100) end
    v = v - (t.base or 0)
    if v ~= 0 then totals[#totals + 1] = { label = t.label, text = string.format("%.4g", (t.from or 0) + v / (t.div or 1)) .. (t.unit or "") } end
  end
  -- (keyword help: it is your Ailment Threshold, half your Life, that Freeze is measured by; these lines raise it for Freeze alone)
  local frost, frostInc, frostMore = db:Sum("BASE", nil, "FreezeThreshold"), db:Sum("INC", nil, "FreezeThreshold"), db:More(nil, "FreezeThreshold")
  if frost ~= 0 or frostInc ~= 0 or frostMore ~= 1 then totals[#totals + 1] = { label = "Your Freeze Threshold", text = n(((out.AilmentThreshold or 0) + frost) * math.max(1 + frostInc / 100, 0) * frostMore) } end
  local every = db:Sum("BASE", nil, "OurFissureEvery")
  if every > 0 and fissure > 0 then totals[#totals + 1] = { label = "Damage a second from each Molten Fissure's Aftershocks", text = n(fissure / every) } end
  if db:Flag(nil, "OurCompanionLeech") and (out.LifeLeechGainRate or 0) > 0 then totals[#totals + 1] = { label = "Life your Companion Leeches each second", text = n(out.LifeLeechGainRate) } end
  -- (Wind Blades: ten at most, each 20% of the Physical Hit that left it)
  if db:Sum("BASE", nil, "OurWindBlades") > 0 then
    local hit = ((out.MainHand or {}).PhysicalHitAverage or 0)
    if hit > 0 then totals[#totals + 1] = { label = "Damage of ten Wind Blades", text = n(hit * 2) } end
  end
  -- (Self Immolation: what your own Ignite does to you, by your resistance and what lowers Ignite on you)
  if db:Flag(nil, "OurIgnitesReflected") and (out.IgniteDPS or 0) > 0 then
    local taken = calcLib.mod(db, nil, "DamageTaken", "FireDamageTaken", "ElementalDamageTaken", "DamageTakenOverTime", "FireDamageTakenOverTime") * (1 - (out.FireResistOverTime or out.FireResist or 0) / 100)
    local mine = out.IgniteDPS / math.max(out.IgniteEffMult or 1, 0.01) * calcLib.mod(db, nil, "SelfIgniteMagnitude", "SelfIgniteEffect") * taken
    totals[#totals + 1] = { label = "Fire Damage a second your own Ignite does to you", text = n(mine) }
  end
  table.sort(totals, function(x, y) return x.label < y.label end)
  if #totals > 0 then lines[#lines + 1] = "_totals\t" .. json.encode(totals) end
  local lasts = {}
  for _, t in ipairs(ourLasts or {}) do
    local inc, add = db:Sum("INC", nil, t.name), db:Sum("BASE", nil, t.name)
    if t.name == "OurRageFade" and inc ~= 0 then add = add + db:Sum("BASE", nil, "InherentRageLossDelay") end
    if inc ~= 0 or add ~= 0 then
      local more = 1
      if t.effect then inc = inc + db:Sum("INC", nil, "Duration") more = db:More(nil, "Duration") end
      lasts[#lasts + 1] = { label = t.label, seconds = short((t.base + add) * math.max(1 + inc / 100, 0) * more) }
    end
  end
  local faster = db:Sum("INC", nil, "ArchonRecoverySpeed")
  if db:Flag(nil, "ArchonNoRecovery") then lasts[#lasts + 1] = { label = "The wait after an Archon Buff", seconds = 0 }
  elseif faster ~= 0 then lasts[#lasts + 1] = { label = "The wait after an Archon Buff", seconds = short(20 / math.max(1 + faster / 100, 0.01)) } end
  if #lasts > 0 then lines[#lines + 1] = "_lasts\t" .. json.encode(lasts) end
end

function engOutput()
  local b = build()
  handsOnly(b)
  local out = b.calcsTab.mainOutput or {}
  local lines = {}
  numberLines(out, lines)
  otherSpirit(b, out, lines)
  -- every skill group, so the page can offer the same "main skill" choice as the calculator
  for i, g in ipairs(b.skillsTab.socketGroupList or {}) do
    lines[#lines + 1] = "_group" .. i .. "\t" .. tostring(g.displayLabel or "?") .. (g.enabled and "" or " (off)")
    if g.source == "Default Attack" then lines[#lines + 1] = "_groupplain" .. i .. "\ttrue" end      -- (nobody picks it by taking another skill out: 28 Dec 2026)
  end
  -- every skill in each group by the engine's own name, the ones a gem brings along too (Comet's Starfall, Twister's Ice Fragments):
  -- the damage list names those, and no group's label does (24 Dec 2026)
  do
    local at, own, e = {}, {}, b.calcsTab.mainEnv
    for i, g in ipairs(b.skillsTab.socketGroupList or {}) do at[g] = i end
    for _, s in ipairs(e and e.player and e.player.activeSkillList or {}) do
      local i, ge = s.socketGroup and at[s.socketGroup], s.activeEffect and s.activeEffect.grantedEffect
      if i and ge and ge.name then own[i] = own[i] or {}; own[i][#own[i] + 1] = tostring(ge.name) end
    end
    for i, names in pairs(own) do lines[#lines + 1] = "_groupskills" .. i .. "\t" .. table.concat(names, "|") end
  end
  -- a beast or spectre whose name and Spirit another monster with other attacks shares: nothing in the game's answer, or a guide's
  -- words, tells them apart, so the page says which one is counted ("Vaal Guard|Explosive Grenade, ...", 26 Dec 2026)
  do
    local told, all = {}, {}
    for _, g in ipairs(b.skillsTab.socketGroupList or {}) do
      local id = g.enabled and g.gemList[1] and g.gemList[1].skillMinion
      local m = id and data.spectres[id]
      if m and m.name and not told[m.name] then
        local twins = false
        for other, q in pairs(data.spectres) do
          if other ~= id and q.name == m.name and q.spectreReservation == m.spectreReservation and table.concat(q.skillList or {}, ",") ~= table.concat(m.skillList or {}, ",") then twins = true end
        end
        if twins then
          local does, seen = {}, {}
          for _, s in ipairs(m.skillList or {}) do
            local nm = data.skills[s] and data.skills[s].name
            if nm and nm ~= "Default Attack" and nm ~= "Basic Attack" and not seen[nm] then seen[nm] = true; does[#does + 1] = (tostring(nm):gsub("[|;\t\n]", " ")) end
          end
          told[m.name] = true
          all[#all + 1] = m.name .. "|" .. table.concat(does, ", ")
        end
      end
    end
    if #all > 0 then lines[#lines + 1] = "_monsterTwins\t" .. table.concat(all, ";;") end
  end
  lines[#lines + 1] = "_mainGroup\t" .. tostring(b.mainSocketGroup)
  -- the weapon set these numbers are for: the main skill's own when it is used with one only (27 Dec 2026: nothing said which)
  if b.calcsTab.mainEnv and b.calcsTab.mainEnv.weaponSet then lines[#lines + 1] = "_weaponSet\t" .. tostring(b.calcsTab.mainEnv.weaponSet) end
  -- how many Infusions it can hold and for how long, when something of its own changes that: 3 of each for 20 seconds else (the game's own
  -- words, docs/game/glossary.md; 27 Dec 2026)
  do
    local db = b.calcsTab.mainEnv and b.calcsTab.mainEnv.modDB
    local all, time, own = db and db:Sum("BASE", nil, "InfusionMax") or 0, db and calcLib.mod(db, nil, "InfusionDuration") or 1, {}
    for _, e in ipairs({ "Cold", "Fire", "Lightning" }) do own[e] = db and db:Sum("BASE", nil, e .. "InfusionMax") or 0 end
    if all ~= 0 or time ~= 1 or own.Cold ~= 0 or own.Fire ~= 0 or own.Lightning ~= 0 then
      for e, n in pairs(own) do lines[#lines + 1] = string.format("OurInfusions%s\t%d", e, 3 + all + n) end
      lines[#lines + 1] = string.format("OurInfusionTime\t%.6g", 20 * time)
    end
  end
  -- how far recovery that Overflows takes you past the maximum: half of it at most (eng_hooks_gear.py; 27 Dec 2026)
  for _, r in ipairs({ "Life", "Ward" }) do
    local db = b.calcsTab.mainEnv and b.calcsTab.mainEnv.modDB
    local past = (out[r] or 0) * math.min(db and db:Sum("BASE", nil, "OurOverflow" .. r) or 0, 50) / 100
    if past > 0 then lines[#lines + 1] = string.format("Our%sOverflow\t%.6g", r, past) end
  end
  -- the rewards of the guide or the character that stand in their quest's box ("box|which of its choices", 0: a box to tick), and the rest
  if ourQuestBoxes then
    local t = {}
    for i, x in ipairs(ourQuestBoxes) do t[i] = x[1] .. "|" .. x[2] end
    lines[#lines + 1] = "_questBoxes\t" .. table.concat(t, ";;")
    if ourQuestBoxes.left ~= "" then lines[#lines + 1] = "_questLeft\t" .. ourQuestBoxes.left end
  end
  -- (each skill's own damage, the calculator's Full DPS list, is in numberLines: "name|damage", the page opens on the strongest)
  local env = b.calcsTab.mainEnv
  local skill = env and env.player and env.player.mainSkill
  if skill and skill.activeEffect and skill.activeEffect.grantedEffect then
    lines[#lines + 1] = "_mainSkill\t" .. tostring(skill.activeEffect.grantedEffect.name)
    -- the versions of its damage the calculator works out one at a time (Spark: Base or Cold-Infused; Fireball: the
    -- Projectile, its Explosion), and the one these numbers are for (23 Dec 2026: only the first was ever shown)
    local sets, names = skill.activeEffect.grantedEffect.statSets or {}, {}
    for i, set in ipairs(sets) do names[i] = StripEscapes(tostring(set.label or i)):gsub("[\t\n|;]", " ") end
    if #names > 1 then
      lines[#lines + 1] = "_parts\t" .. table.concat(names, ";;")
      lines[#lines + 1] = "_part\t" .. tostring(skill.activeEffect.statSet and skill.activeEffect.statSet.index or 1)
      lines[#lines + 1] = "_partOf\t" .. tostring((skill.activeEffect.grantedEffect.ourReal or skill.activeEffect.grantedEffect).id)      -- (ourReal: the Squire's)
    end
    do
      local list, own, src = minionCommands(b)
      local t = {}
      for i, c in ipairs(list) do t[i] = c.id .. ":" .. c.set .. "|" .. tostring(c.name):gsub("[\t\n|;]", " ") .. (c.own and "|own" or "") end
      if #t > 0 then
        lines[#lines + 1] = "_commands\t" .. table.concat(t, ";;")
        lines[#lines + 1] = "_commandOwn\t" .. own.name:gsub("[\t\n|;]", " ") .. "|" .. (own.command and 1 or 0)
        if src.ourCommand then lines[#lines + 1] = "_command\t" .. src.ourCommand end
      end
    end
    -- a triggered skill's source ("Cast on Critical's Trigger: Spark"), for how often a meta gem fires
    if type(skill.infoMessage) == "string" then lines[#lines + 1] = "_info\t" .. skill.infoMessage:gsub("[\t\n]", " ") end
  end
  -- which gems and items ask for more of an attribute than the build has: "name|what it needs" with ;; between them
  -- (23 Dec 2026: a character 16 Intelligence short had every spell off, and the page only showed a red number)
  local cenv = b.calcsTab.calcsEnv
  local bd = cenv and cenv.player and cenv.player.breakdown
  for _, attr in ipairs({ "Str", "Dex", "Int" }) do
    local need, seen = {}, {}
    for _, row in ipairs(bd and bd["Req" .. attr] and bd["Req" .. attr].rowList or {}) do
      if type(row.req) == "string" then                 -- (its own mark for one that is not met)
        local nm = StripEscapes(tostring(row.sourceName or row.source)):gsub(" %d+/%d+$", ""):gsub("[\t\n|;]", " ")
        if not seen[nm] then seen[nm] = true; need[#need + 1] = nm .. "|" .. tostring(row.reqNum) end
      end
    end
    if #need > 0 and (out["Req" .. attr] or 0) > (out[attr] or 0) then lines[#lines + 1] = "_short" .. attr .. "\t" .. table.concat(need, ";;") end
  end
  -- the slots it wears something in: an item it cannot read (a base it does not know) leaves its slot empty, and nothing
  -- said so (23 Dec 2026); the page compares this with what it sent
  local worn = {}
  for name, s in pairs(b.itemsTab and b.itemsTab.slots or {}) do
    if type(name) == "string" and type(s) == "table" and s.selItemId and s.selItemId ~= 0 and b.itemsTab.items[s.selItemId]
      -- (Prospero's Coins count with the passive that lets you wear them; 26 Dec 2026)
      and not (name:match("^Prospero's Coin") and not b.calcsTab.mainEnv.modDB:Flag(nil, "EnableProsperosCoins")) then worn[#worn + 1] = name end
  end
  -- the runes on the body, which count with Runic Meridians
  if b.calcsTab.mainEnv.modDB:Flag(nil, "SocketRunesOnCharacter") then
    for name, s in pairs(b.itemsTab.runeSlots or {}) do
      local r = s:GetSelValue()
      if r and r.name ~= "None" then worn[#worn + 1] = name end
    end
  end
  table.sort(worn)
  lines[#lines + 1] = "_worn\t" .. table.concat(worn, ";;")
  -- an item whose base shares its name with others, where nothing said which it is: what it was counted as (OurRest.lua ourBase, 28 Dec 2026)
  local twins, told = {}, {}
  for _, name in ipairs(worn) do
    local s = b.itemsTab.slots[name]
    local item = s and b.itemsTab.items[s.selItemId]
    if item and item.ourUnsure and not told[item.ourUnsure] then told[item.ourUnsure] = true; twins[#twins + 1] = item.ourUnsure end
  end
  -- (two passives called Devastation and two called Strike True can be anointed: the calculator takes one of them)
  local tree = b.spec.tree
  if not tree.ourSameName then
    tree.ourSameName = {}
    for _, n in pairs(tree.nodes) do
      if n.type == "Notable" and not n.ascendancyName and n.group and n.recipe and #n.recipe > 0 then local k = n.dn:lower(); tree.ourSameName[k] = (tree.ourSameName[k] or 0) + 1 end
    end
  end
  for _, name in ipairs(b.calcsTab.mainEnv.modDB:List(nil, "GrantedPassive")) do
    local n = type(name) == "string" and (tree.ourSameName[name:lower()] or 0) > 1 and tree.notableMap[name:lower()]
    if n and not told[n.dn] then
      told[n.dn] = true
      twins[#twins + 1] = "The tree has " .. tree.ourSameName[name:lower()] .. " passives called " .. n.dn .. ", and an anoint says only the name. Counted: " .. table.concat(n.sd or {}, ", "):gsub("[\t\n]", ", ") .. "."
    end
  end
  if #twins > 0 then lines[#lines + 1] = "_baseTwins\t" .. table.concat(twins, ";;") end
  pcall(flaskLines, b, b.calcsTab.mainEnv, out, lines)
  extraSaid(b, lines)
  local okRows, errRows = pcall(passiveRows, b, b.calcsTab.mainEnv, out, lines)
  if not okRows then lines[#lines + 1] = "_rowsError\t" .. tostring(errRows) end
  local okUnread, unread = pcall(unreadLines, b, b.calcsTab.mainEnv)
  if okUnread and unread ~= "" then lines[#lines + 1] = "_unread\t" .. unread end
  local okSilent, silent, asYou = pcall(silentSkills, b, b.calcsTab.mainEnv)
  if okSilent and silent ~= "" then lines[#lines + 1] = "_silent\t" .. silent end
  if okSilent and asYou ~= "" then lines[#lines + 1] = "_asYou\t" .. asYou end
  local dps = {}
  for _, s in ipairs(out.SkillDPS or {}) do dps[s.name] = (dps[s.name] or 0) + (s.dps or 0) * (s.count or 1) end
  local squire = ourSquireSays and env and ourSquireSays(env, dps)
  if squire then lines[#lines + 1] = "_squire\t" .. squire:gsub("[\t\n]", " ") end
  if okUnread and #whyNone > 0 then lines[#lines + 1] = "_noNumber\t" .. require("dkjson").encode(whyNone) end
  lines[#lines + 1] = "_class\t" .. tostring(b.spec and b.spec.curClassName)
  lines[#lines + 1] = "_ascendancy\t" .. tostring(b.spec and b.spec.curAscendClassName)
  lines[#lines + 1] = "_level\t" .. tostring(b.characterLevel)
  return table.concat(lines, "\n")
end

-- The settings the engine offers for the loaded build (its Config tab): the enemy, your conditions, charges, skill
-- options. Only the ones that matter for this build (the tab's own "is this shown" test), each with its section, kind,
-- label, choices and current value, as JSON.
-- the calculator looks at the main skill, or knows a few wordings only, for some of them: offered whenever a line of the build uses the condition
-- (26 Dec 2026: Momentum's was hidden in 25 of 26 builds, the armour one in 41). Those in NEVER change nothing or ask twice.
local function uses(env, list, name) return env and env[list] and env[list][name] and true or false end
-- does anything but a setting ask for this? (the count of Warcries, empty, asked whether you had used one: every build was offered it)
-- (and any modifier of Fire Damage counted as asking whether the enemy Burns)
local function asked(env, name, list)
  for _, m in ipairs(env and env[list or "conditionsUsed"] and env[list or "conditionsUsed"][name] or {}) do
    for _, t in ipairs(m.source ~= "Config" and m or {}) do if t.var == name or t.varList and isValueInArray(t.varList, name) then return true end end
  end
  return false
end
-- does any line the build wears or has taken hold this (a tag's var, a gem line's keyword)?
-- (gone through once for a whole list of settings: once for each of the 800 took 4 to 10 seconds a sum; 27 Dec 2026)
local held
local function holds()
  local o = { keyword = {} }
  local function look(t, depth)
    if depth > 6 then return end
    for k, v in pairs(t) do
      if k == "keywordList" and type(v) == "table" then for _, x in ipairs(v) do o.keyword[x] = true end end
      if type(v) == "table" then look(v, depth + 1) elseif v == v then o[k] = o[k] or {} o[k][v] = true end
    end
  end
  local b = build()
  for _, node in pairs(b.spec and b.spec.allocNodes or {}) do look(node.modList or {}, 0) end
  for _, x in ipairs(ourExtra or {}) do look(x.mods or modLib.parseMod(x.line) or {}, 0) end
  for name, s in pairs(b.itemsTab and b.itemsTab.slots or {}) do
    local item = type(s) == "table" and s.selItemId and s.selItemId ~= 0 and b.itemsTab.items[s.selItemId]
    if item then look(item.modList or {}, 0) look(item.slotModList or {}, 0) end
  end
  return o
end
local function has(key, value)
  local o = held or holds()
  return o[key] and o[key][value] or false
end
local OFFER = {
  conditionEnemyArmourBroken = function(env) return uses(env, "enemyConditionsUsed", "ArmourFullyBroken") end,
  momentumDamage = function(env) return uses(env, "conditionsUsed", "Moved2m") end,
  conditionUsedWarcryRecently = function(env) return uses(env, "multipliersUsed", "WarcryUsedRecently") or asked(env, "UsedWarcryRecently") end,
  -- (the calculator hides it while a Minion is the skill looked at: your other skills count in the whole damage, and so do the lines that give Minions more by your Rage, 28 Dec 2026)
  multiplierRage = function(env) return env and env.minion and env.modDB:Flag(nil, "Condition:CanGainRage") end,
  bannerValour = function(env) return env and env.modDB:Flag(nil, "OurGainsValour") end,
  ourGemsCorrupted = function() return has("keyword", "corrupted") end,
  -- (the calculator asks it only when the Totem setting is ticked by hand; a Totem Skill counts by itself now)
  TotalTotemLife = function(env) return env and env.modDB.conditions.HaveTotem and env.modDB:Sum("BASE", nil, "TakenFromTotemsBeforeYou") > 0 end,
}
-- of a line the build has for its other weapon set only too: the main skill never asks there, its other skills do (26 Dec 2026)
for _, name in ipairs({ "NebulochShare", "Olrovasara", "MissingConcentration", "GloryConsumed", "IgnitedSeconds", "FireAdaptations", "ColdAdaptations", "LightningAdaptations",
  "DifferentAttacks", "DarknessSpent", "SpellsEchoed", "HazardSeconds", "ShapeshiftedSeconds", "GlorySkills", "PowerShare", "HitsRecently" }) do
  OFFER["multiplierOur" .. name] = function() return has("var", "Our" .. name) end
end
OFFER.conditionOurInManaTempest = function() return has("var", "OurInManaTempest") end
-- (these two turn themselves on: the switch shows whichever skill the figures are for, 26 Dec 2026)
-- (Ulaman's Gaze, Riptide: the calculator asks for the Parry skill only. The items' own settings: ourOffer in tools/eng_words/items.lua, 27 Dec 2026)
OFFER.parryActive = function(env) return env and env.modDB:Flag(nil, "CanParry") or has("var", "ParryActive") end
-- (offered only when something of the build asks for it: they were there for every build, or for any with a Triggered, Shapeshift or Warcry Skill,
-- and did nothing, 27 Dec 2026)
local ONLY = { conditionTriggeredSkillRecently = "TriggeredSkillRecently", conditionShapeshiftToHuman = "ShapeshiftToHuman", conditionShapeshifted = "Shapeshifted",
  conditionInfusionConsumedRecently = "InfusionConsumedRecently", conditionEnemyBurning = "Burning" }
-- (the same for these, offered to everybody: a Cooldown some use does not spend, more jewels of one kind than it allows, a resistance set above the most.
-- And a chance to ignore Physical Damage Reduction, which Bloodstalker has at 100%: nothing to choose there)
local WHEN = {
  cooldownMode = function(env)
    for _, s in ipairs(env and env.player.activeSkillList or {}) do if s.skillModList and s.skillModList:Sum("BASE", s.skillCfg, "CooldownChanceNotConsume") > 0 then return true end end
    return false
  end,
  ignoreJewelLimits = function(env, b)
    local n = {}
    for id, slot in pairs(b.itemsTab.sockets or {}) do
      local item = b.spec.allocNodes[id] and slot.selItemId and slot.selItemId ~= 0 and b.itemsTab.items[slot.selItemId]
      if item and item.limit then
        local key = item.base.subType == "Timeless" and "Historic" or item.title or ""
        n[key] = (n[key] or 0) + 1
        if n[key] > item.limit then return true end
      end
    end
    return env and env.itemWarnings and env.itemWarnings.jewelLimitWarning and true or false
  end,
  ChanceToIgnoreEnemyPhysicalDamageReductionMode = function(env)
    for _, s in ipairs(env and env.player.activeSkillList or {}) do
      local n = s.skillModList and s.skillModList:Sum("BASE", s.skillCfg, "ChanceToIgnoreEnemyPhysicalDamageReduction") or 0
      if n > 0 and n < 100 then return true end
    end
    return false
  end,
  enemyMaxResist = function(env)
    for _, k in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do if (env and env.configInput["enemy" .. k .. "Resist"] or 0) > data.misc.EnemyMaxResist then return true end end
    return false
  end,
}
-- one of ours that says only which line it is for (ourOffer) is offered by that line alone: the calculator shows what has no condition of its own always
-- (a map's kind of monster, and its Curse, were there for every build)
local function bare(v)
  if v.ourBare == nil then
    v.ourBare = v.ourOffer and true or false
    for k in pairs(v) do if type(k) == "string" and k:find("^if%u") then v.ourBare = false end end
  end
  return v.ourBare
end
OFFER.conditionHaveTotem = function() return has("var", "HaveTotem") end
OFFER.conditionHaveEnergyShield = function() return has("var", "HaveEnergyShield") end
OFFER.multiplierOurDarkness = function() return has("var", "Ambushing") or has("name", "Multiplier:OurDarknessMax") end          -- (27 Dec 2026)
OFFER.multiplierOurPuppetStacks = function(env) return has("name", "PuppetMasterStackChance") or uses(env, "skillsUsed", "Puppet Master I") or uses(env, "skillsUsed", "Puppet Master II") end
OFFER.multiplierOurKeeperTraining = function() return has("var", "OurKeeperTraining") end
-- (of the Command picked for the Minion, 27 Dec 2026)
local function picked(env) local e = env and env.player.mainSkill and env.player.mainSkill.activeEffect return e and e.srcInstance and e.srcInstance.ourCommand end
OFFER.multiplierOurCommandUses = function(env) return picked(env) ~= nil end
OFFER.multiplierOurCommandHits = function(env)
  local m = picked(env) and env.player.mainSkill.minion
  for _, set in ipairs(m and m.mainSkill and m.mainSkill.activeEffect.grantedEffect.statSets or {}) do
    for _, st in ipairs(set.constantStats or {}) do if st[1] == "our_command_hits" then return true end end
  end
  return false
end
OFFER.multiplierImpalesOnEnemy = function() return has("var", "ImpaleStacks") end
OFFER.conditionOurJaggedGround = function() return has("var", "OurOnJaggedGround") end
OFFER.conditionOurHeatConsumed = function(env) return has("var", "OurHeatConsumed") and (uses(env, "skillsUsed", "Explosive Grenade") or uses(env, "skillsUsed", "Cluster Grenade") or uses(env, "skillsUsed", "Incendiary Shot")) end
-- (anyone with Thorns: how often they go off was asked only of those with a line about it, and theirs could not be counted; 27 Dec 2026)
OFFER.multiplierOurThornsASecond = function(env) for _, s in ipairs(env and env.player and env.player.activeSkillList or {}) do if s.activeEffect.grantedEffect.id == "ThornsPlayer" then return true end end end
OFFER.conditionOurWardToSpend = function() return has("var", "OurWardToSpend") end
OFFER.conditionOurCompanionsHitMarked = function() return has("var", "OurCompanionsHitMarked") end
OFFER.multiplierOurJudgementStages = function(env)
  for _, s in ipairs(env and env.player.activeSkillList or {}) do
    local m = s.minion and s.minion.mainSkill
    if m and m.activeEffect.grantedEffect.id == "HandSlamSandDjinn" then return true end
  end
end
-- (an Impale from an item or a passive: Belmund's Bane, Dreadfist, Weapon Mastery: Malice. The skills' own: config.lua. 27 Dec 2026)
OFFER.multiplierOurExtractShare = function(env)
  for _, s in ipairs(env and env.player.activeSkillList or {}) do
    if s.skillModList and not s.minion and (s.skillModList:HasMod("BASE", s.weapon1Cfg or s.skillCfg, "OurImpales", "OurImpalesOnCrit") or s.weapon2Cfg and s.skillModList:HasMod("BASE", s.weapon2Cfg, "OurImpales", "OurImpalesOnCrit")) then return true end
  end
end
-- (a skill that makes more Fissures than one, and the Skill the engine calls Honourbound: neither was ever offered)
OFFER.multiplierOurFissuresHit = function(env)
  for _, s in ipairs(env and env.player.activeSkillList or {}) do
    if s.skillModList and s.skillTypes[SkillType.CreatesFissure] and s.skillModList:Sum("BASE", s.skillCfg, "OurExtraFissures") > 0 then return true end
  end
end
-- (these are set off on Ignited enemies only: tools/eng_words/gemwords.lua, 28 Dec 2026)
OFFER.conditionEnemyIgnited = function(env)
  for _, n in ipairs({ "Volcanic Eruption", "Fan The Flames I", "Fan The Flames II" }) do if uses(env, "skillsUsed", n) then return true end end
end
OFFER.multiplierOurMinionDeaths = function(env) return uses(env, "skillsUsed", "Werewolf Pack") end
OFFER.conditionOurHonourbound = function(env) return uses(env, "skillsUsed", "Honourbound") end
OFFER.multiplierOurImpalesExtracted = function() return has("var", "OurImpalesExtracted") end
OFFER.multiplierOurNecroticPoisons = function() return has("var", "OurNecroticPoisons") end
OFFER.skillChainCount = function(env) return env and env.skillsUsed and env.skillsUsed["Exsanguinate"] end
OFFER.skillPierceCount = function(env) return env and env.skillsUsed and env.skillsUsed["Frostbolt"] and uses(env, "perStatsUsed", "PiercedCount") end
-- on by themselves when the build has what they ask for (tools/eng_patch.py, 26 Dec 2026): shown as on, and switching one off counts
-- (and what the skill the numbers are for settles, or having no Runic Ward: tools/eng_hooks_rest.py, 28 Dec 2026)
local OWN = { conditionHaveEnergyShield = "HaveEnergyShield", conditionHaveTotem = "HaveTotem", useFrenzyCharges = "OurNeedsFrenzy", conditionHitMeleeRecently = "HitMeleeRecently",
  conditionHitProjectileRecently = "HitProjectileRecently", conditionTriggeredSkillRecently = "TriggeredSkillRecently", conditionInfusionConsumedRecently = "InfusionConsumedRecently", conditionNoRunicWard = "NoRunicWard",
  conditionCritRecently = "CritRecently", conditionSkillCritRecently = "SkillCritRecently", conditionCritInPast8Sec = "CritInPast8Sec" }
-- (Perforate's stance and overlapping spikes are of the first game: nothing reads them, 27 Dec 2026. The boss skills are the first game's too,
-- Shaper, Sirus, Maven ..., with its numbers. Nothing in the game gives Adrenaline, Chaotic Might, Unnerve or Covered in Frost any more, Flicker Strike
-- has no cooldown, no Minion has a line that counts its Charges, a spear of Spearfield no longer grows stronger with time, and none of the monsters
-- that can be a Spectre or Companion has a buff, no Companion a Curse, that changes a number: each was tried. No text of this game says what
-- Rampage gives, and what is asked of a Hit with a Spell only gives a chance to Hinder. Asked in our own words instead: Dark
-- Pact's Life (multiplierOurPactLife), a Shade's (multiplierOurShadeLife), what Elemental Discharge Consumes (multiplierOurConsumedFire, Cold, Lightning))
local NEVER = { buffAdrenaline = true, buffChaoticMight = true, minionbuffChaoticMight = true, conditionEnemyUnnerved = true, conditionEnemyCoveredInFrost = true, FlickerStrikeBypassCD = true,
  minionsUsePowerCharges = true, minionsUseFrenzyCharges = true, minionsUseEnduranceCharges = true, TotalRadianceSentinelLife = true, darkPactSkeletonLife = true,
  conditionIgniteConsumed = true, conditionFreezeConsumed = true, conditionShockConsumed = true, conditionOldSpear = true, raiseSpectreEnableBuffs = true, summonCompanionEnableBuffs = true, summonCompanionEnableCurses = true,
  presetBossSkills = true, enemyDamageRollRange = true, hoaOverkill = true, conditionSprinting = true, multiplierRampage = true, conditionHitSpellRecently = true, tornadoShotSecondaryHitChance = true, conditionReloadedRecently = true, bannerValour = true, bloodSandStance = true, perforateSpikeOverlap = true }
local varList
local function upLabel(b, env, slotName)
  local s = b.itemsTab.slots[slotName]
  local item = s and s.selItemId and s.selItemId ~= 0 and b.itemsTab.items[s.selItemId]
  if not item or not (item.type == "Flask" or item.type == "Charm") then return nil end
  for _, v in ipairs(ourOwn(item)) do if v.k == "constant" then return nil end end
  local gives = item.type == "Charm" and has("var", "UsingCharm") or item.type == "Flask" and (has("var", "UsingFlask") or has("var", item.base.flask and item.base.flask.life and "UsingLifeFlask" or "UsingManaFlask"))
  for _, k in ipairs({ "buffModList", "modList" }) do
    for _, m in ipairs(item[k] or {}) do if not m.name:find("^OurBottle") and not (ourNoMaths or {})[m.name] and m.name ~= "OurNoNumber" and not m.name:find("^Flask") and not m.name:find("^Multiplier:QualityOn") and m.name ~= "LootRarity" then gives = true end end
  end
  local name = StripEscapes(tostring(item.title and item.title ~= "Planned item" and item.title or item.baseName))
  return gives and "Is " .. (name:find("^The ") and "" or "your ") .. name .. " up?" or nil      -- ("Is your The Fall of the Axe up?")
end
-- the other settings that were one with this (the end of tools/eng_words/config.lua): shown for what they are about as well
local function also(list, env)
  for _, w in ipairs(list or {}) do
    for _, name in ipairs(type(w.ifSkill) == "table" and w.ifSkill or { w.ifSkill }) do if uses(env, "skillsUsed", name) then return true end end
    if w.ourOffer and has("var", w.ourOffer) or uses(env, "multipliersUsed", w.ifMult) or uses(env, "conditionsUsed", w.ifCond) then return true end
  end
  return false
end
function engConfigOptions()
  local json = require("dkjson")
  local b = build()
  local tab = b.configTab
  varList = varList or LoadModule("Modules/ConfigOptions")
  local out, section = {}, "General"
  held = holds()
  local input = (tab.configSets and tab.configSets[tab.activeConfigSetId] and tab.configSets[tab.activeConfigSetId].input) or tab.input or {}
  for _, v in ipairs(varList) do
    if v.section then
      section = v.section
    elseif v.var and v.type ~= "text" then
      local c = tab.varControls[v.var]
      -- ("Is <this flask> up?": by the name of what is worn, and only when it gives something while it lasts, 27 Dec 2026)
      local bottle = v.ourSlot and upLabel(b, b.calcsTab.mainEnv, v.ourSlot)
      -- (its own words back when nothing is worn there: the bottle of a build before stood on, 28 Dec 2026)
      if v.ourSlot then v.ourLabel = v.ourLabel or v.label; v.label = bottle or v.ourLabel end
      -- (the calculator shows every one that is set, so it is asked as if this one were not. One set for another build and not asked here still
      -- counts: the page lists it apart, calc.js)
      local mine, env = input[v.var], b.calcsTab.mainEnv
      input[v.var] = nil
      local ok, shown = pcall(function() if WHEN[v.var] then return WHEN[v.var](env, b) end if ONLY[v.var] then return has("var", ONLY[v.var]) or asked(env, ONLY[v.var]) or asked(env, ONLY[v.var], "enemyConditionsUsed") or has("name", "OurBrings:" .. v.var) or also(v.ourAlso, env) end return (not NEVER[v.var] and not bare(v) and c and c:IsShown()) or (OFFER[v.var] and OFFER[v.var](env)) or (v.ourOffer and has("var", v.ourOffer)) or has("name", "OurBrings:" .. v.var) or also(v.ourAlso, env) end)
      input[v.var] = mine
      if bottle then ok, shown = true, true end
      local set = mine ~= nil and (mine ~= false or v.defaultState) and not (ok and shown)      -- (one that is on by itself and was put off, too)
      if set then
        for _, x in ipairs(v.implyCondList or { v.implyCond }) do if uses(env, "conditionsUsed", x) then set, shown = false, true end end
        if v.implyEnemyCond and uses(env, "enemyConditionsUsed", v.implyEnemyCond) or v.implyMinionCond and uses(env, "minionConditionsUsed", v.implyMinionCond) then set, shown = false, true end
      end
      if ok and shown or set then
        -- a setting for several skills is named after the one this build has ("Dread Banner" was said of War Banner), and one
        -- the calculator fills in itself when left empty says so (25 Dec 2026)
        local used, sk = b.calcsTab.mainEnv and b.calcsTab.mainEnv.skillsUsed or {}, v.ifSkill
        if type(sk) == "table" then
          sk = v.ifSkill[1]
          for _, x in ipairs(v.ifSkill) do if used[x] then sk = x break end end
        end
        if type(sk) == "string" and data.skills[sk] then sk = data.skills[sk].name or sk end      -- (one given by its id: "DestructiveLinkSkeletonBombadierMinion: Maximum Life of ...", 28 Dec 2026)
        local e = { var = v.var, type = v.type, label = StripEscapes(v.label or v.var), section = section, elsewhere = set or nil,
                    tip = v.tooltip and type(v.tooltip) == "string" and (StripEscapes(v.tooltip):sub(1, 2000):gsub("([^%.])%.%.$", "%1.")) or nil, value = input[v.var],
                    skill = sk or nil,
                    filled = (v.defaultPlaceholderState or (type(v.tooltip) == "string" and v.tooltip:find("Assumes calculated average", 1, true))) and true or nil }
        if v.list then
          e.list = {}
          for i, it in ipairs(v.list) do e.list[i] = { val = it.val, label = StripEscapes(tostring(it.label or it.val)) } end
          e.default = v.list[v.defaultIndex or 1] and v.list[v.defaultIndex or 1].val
        else
          e.default = v.defaultState
          if OWN[v.var] and b.calcsTab.mainEnv and b.calcsTab.mainEnv.modDB.conditions[OWN[v.var]] then e.default = true end
        end
        out[#out + 1] = e
      end
    end
  end
  held = nil
  return json.encode(out)
end

-- Every passive's value for the loaded build, the engine's own "node power": for each passive not taken, how much
-- damage (offence) and defence it adds; for each one taken, what refunding it costs. The engine's own builder is run to
-- the end at once (in its app it runs a little each frame). "id\toffence\tdefence\tpathOffence" lines, then the largest.
function engNodePower(depth)
  local b = build()
  local tab = b.calcsTab
  tab.powerStat = nil                       -- nil = its combined offence and defence measure
  -- only passives within this many points of the tree (the engine's own limit; a whole tree takes about 100 seconds)
  tab.nodePowerMaxDepth = tonumber(depth) or 6
  tab.powerBuildFlag = true
  local calc = tab.miscCalculator
  local whole = calc[1]
  calc[1] = function(override, _, fast) return whole(override, false, fast) end
  local guard = 0
  local ok, err = pcall(function()
    repeat
      tab:BuildPower()
      guard = guard + 1
    until not tab.powerBuilder or guard > 200000
  end)
  calc[1] = whole
  if not ok then error(err, 0) end
  local lines = {}
  for id, node in pairs(b.spec.nodes) do
    local p = node.power
    if p and (p.offence or p.defence) and ((p.offence or 0) ~= 0 or (p.defence or 0) ~= 0) then
      lines[#lines + 1] = string.format("%d\t%.6g\t%.6g\t%s", id, p.offence or 0, p.defence or 0, node.alloc and "1" or "0")
    end
  end
  local mx = tab.powerMax or {}
  lines[#lines + 1] = string.format("_max\t%.6g\t%.6g\t0", mx.offence or 0, mx.defence or 0)
  return table.concat(lines, "\n")
end

-- What each taken passive is worth in the loaded build (22 Dec 2026): the whole calculation again without that one
-- passive. "id<tab>damage<tab>effective health<tab>how many numbers changed<tab>weapon set<tab>the first of them" lines,
-- after a "base" line. With every condition ticked (engConfigOptions lists the ones the build has), a passive that
-- (sets "13": only the passives of weapon sets I and III, "0" those always on; none: all) changes no number has nothing in the build to work with, or is one the calculator does not know.
function engTreeWorth(sets)
  local b = build()
  local calc, base = b.calcsTab:GetMiscCalculator()
  local function flat(o)
    local r = {}
    local function add(p, t) for k, v in pairs(t) do if type(v) == "number" then r[p .. tostring(k)] = v elseif type(v) == "boolean" then r[p .. tostring(k)] = v and 1 or 0 end end end
    add("", o)
    if type(o.Minion) == "table" then add("Minion.", o.Minion) end
    if type(o.SkillDPS) == "table" then for _, s in ipairs(o.SkillDPS) do local k = "skill:" .. tostring(s.name); r[k] = (r[k] or 0) + (s.dps or 0) * (s.count or 1) end end
    return r
  end
  local was = flat(calc({}, true))
  local lines = {}
  local function n(x) return string.format("%.6g", x or 0) end
  lines[1] = "base\t" .. n(was.FullDPS) .. "\t" .. n(was.TotalEHP)
  for id, node in pairs(b.spec.allocNodes) do
    if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and node.type ~= "Socket" and (not sets or sets == "" or sets:find(tostring(node.allocMode or 0), 1, true)) then
      local ok, o = pcall(calc, { removeNodes = { [node] = true } }, true)
      if ok then
        local now, ch = flat(o), {}
        for k, v in pairs(was) do local w = now[k] or 0; if v ~= w and math.abs(v - w) > 1e-6 * math.max(1, math.abs(v)) then ch[#ch + 1] = k end end
        for k, v in pairs(now) do if was[k] == nil and v ~= 0 then ch[#ch + 1] = k end end
        table.sort(ch)
        lines[#lines + 1] = id .. "\t" .. n(now.FullDPS) .. "\t" .. n(now.TotalEHP) .. "\t" .. #ch .. "\t" .. tostring(node.allocMode or 0) .. "\t" .. table.concat(ch, ",", 1, math.min(#ch, 12))
      else lines[#lines + 1] = id .. "\terr\t" .. tostring(o):sub(1, 80) end
    end
  end
  return table.concat(lines, "\n")
end

-- Trees tried on the loaded build (22 Dec 2026), one per line of specs: "taken off,taken off|added,added". Each is worked
-- out whole, the build itself stays as it is; a jewel goes with its socket. "damage<tab>effective health<tab>life<tab>
-- energy shield<tab>mana<tab>Spirit left<tab>attributes short<tab>crit chance" for each.
function engTryTrees(specs)
  local b = build()
  local calc = b.calcsTab:GetMiscCalculator()
  local lines = {}
  for spec in (specs .. "\n"):gmatch("([^\n]*)\n") do
    local rem, add = {}, {}
    local r, a = spec:match("^([^|]*)|(.*)$")
    for id in (r or ""):gmatch("%d+") do local n = b.spec.nodes[tonumber(id)]; if n then rem[n] = true; rem[n.id] = true end end
    for id in (a or ""):gmatch("%d+") do local n = b.spec.nodes[tonumber(id)]; if n then add[n] = true end end
    local ok, o = pcall(calc, { removeNodes = rem, addNodes = add }, true)
    if ok then
      local short = 0
      for _, k in ipairs({ "Str", "Dex", "Int" }) do short = short + math.max(0, (o["Req" .. k] or 0) - (o[k] or 0)) end
      local crit = o.CritChance or (type(o.MainHand) == "table" and o.MainHand.CritChance) or 0
      lines[#lines + 1] = string.format("%.7g\t%.7g\t%.6g\t%.6g\t%.6g\t%.6g\t%.6g\t%.5g", o.FullDPS or 0, o.TotalEHP or 0, o.Life or 0, o.EnergyShield or 0, o.Mana or 0, o.SpiritUnreserved or 0, short, crit)
    else lines[#lines + 1] = "err\t" .. tostring(o):sub(1, 90) end
  end
  return table.concat(lines, "\n")
end

function engTreeTries(specs, seconds, groups)
  local b = build()
  local list, was, lines = b.skillsTab.socketGroupList, {}, {}
  for i, g in ipairs(list) do was[i] = g.includeInFullDPS end
  local ok, err = pcall(function()
    local calcs, nodes, env = b.calcsTab.calcs, b.spec.nodes, b.calcsTab.mainEnv
    local stop = os.clock() + (tonumber(seconds) or 1e9)
    local part, parts = (groups or ""):match("^part:(%d+)/(%d+)$")
    if part then
      local calc, quick, n = calcs.getMiscCalculator(b), { fullDPSOnly = true }, 0
      local all = calc({}, true, quick).FullDPS or 0
      for i, g in ipairs(list) do if was[i] then n = n + 1 if (n - part) % parts == 0 then
        g.includeInFullDPS = false lines[#lines + 1] = string.format("P\t%d\t%.17g\t%.17g", i, all - (calc({}, true, quick).FullDPS or 0), all) g.includeInFullDPS = true
      end end end
      groups = ""
    elseif groups == "pick" then
      local calc, quick = calcs.getMiscCalculator(b), { fullDPSOnly = true }
      local function full() return calc({}, true, quick).FullDPS or 0 end
      local all, by = full(), {}
      for i, g in ipairs(list) do if was[i] then g.includeInFullDPS = false by[#by + 1] = { i = i, d = all - full() } g.includeInFullDPS = was[i] end end
      table.sort(by, function(x, y) if x.d ~= y.d then return x.d > y.d end return x.i < y.i end)
      local got, pick = 0, {}
      for _, x in ipairs(by) do if #pick < 4 and got < 0.9 * all and x.d > 0 then pick[#pick + 1] = x.i got = got + x.d end end
      groups = table.concat(pick, ",")
      lines[#lines + 1] = "G\t" .. groups .. "\t" .. string.format("%.3f", all > 0 and got / all or 0)
    end
    if groups and groups ~= "" then
      local on = {} for i in groups:gmatch("%d+") do on[tonumber(i)] = true end
      for i, g in ipairs(list) do if was[i] and not on[i] then g.includeInFullDPS = false end end
    end
    local calc = calcs.getMiscCalculator(b)
    local ref = { rem = {}, add = {} }
    local function read(text)
      local r = {}
      for id, mode in (text or ""):gmatch("(%d+):?(%d?)") do local n = nodes[tonumber(id)] if n then r[#r + 1] = { n, tonumber(mode) } end end
      return r
    end
    local function row(o)
      local function n(k) local v = o[k] return type(v) == "number" and v == v and v or 0 end
      local dps, res = n("FullDPS"), 0
      if dps <= 0 then dps = n("TotalDPS") end
      for _, k in ipairs({ "Fire", "Cold", "Lightning" }) do res = res + math.max(0, (o[k .. "ResistMax"] or 75) - n(k .. "Resist")) end
      return string.format("%.7g\t%.7g\t%d\t%d\t%d\t%.6g\t%.4g\t%.6g\t%.6g\t%.6g", dps, math.min(n("TotalEHP"), 1e12), n("ReqStr") - n("Str"), n("ReqDex") - n("Dex"), n("ReqInt") - n("Int"), n("SpiritUnreserved"), res, n("Life"), n("EnergyShield"), n("Mana"))
    end
    -- the loaded build with these taken off (node = true) and these added (node = the weapon set, 0 = both)
    local function try(rem, add)
      local r, a, back = {}, {}, {}
      for n in pairs(rem) do r[n] = true r[n.id] = true end
      for n, mode in pairs(add) do
        a[n] = true
        if (n.allocMode or 0) ~= mode then back[n] = n.allocMode or 0 n.allocMode = mode end
      end
      local fine, o = pcall(calc, { removeNodes = r, addNodes = a }, true)
      for n, mode in pairs(back) do n.allocMode = mode end
      return fine and row(o) or nil
    end
    local function copy(t) local r = {} for k, v in pairs(t) do r[k] = v end return r end
    local function has(n) if ref.add[n] then return true end return n.alloc and not ref.rem[n] end
    local function change(rem, add, n, mode)
      if has(n) then if add[n] then add[n] = nil if n.alloc then rem[n] = true end else rem[n] = true end
      elseif rem[n] and (n.allocMode or 0) == (mode or 0) then rem[n] = nil
      else add[n] = mode or 0 end
    end
    local base, known = nil, {}
    local function key(n, mode)
      local k = (has(n) and "-" or "+") .. tostring(n.modKey) .. "|" .. tostring(n.type) .. (n.isAttribute and "|a" or "") .. "|" .. (n.ascendancyName or "") .. "|" .. (has(n) and (ref.add[n] or n.allocMode) or mode or 0)
      for i, rad in ipairs(env and env.radiusJewelList or {}) do if rad.nodes and rad.nodes[n.id] then k = k .. "|" .. i end end
      return k
    end
    local function several(part)
      local rem, add = copy(ref.rem), copy(ref.add)
      for _, x in ipairs(part) do change(rem, add, x[1], x[2]) end
      return try(rem, add)
    end
    for spec in (specs .. "\n"):gmatch("([^\n]*)\n") do
      local c = spec:sub(1, 1)
      if spec == "" then
      elseif os.clock() > stop then lines[#lines + 1] = "stop" break
      elseif c == "~" or c == "?" then
        base = base or try(ref.rem, ref.add) or ""
        local todo, same = {}, {}
        for _, x in ipairs(read(spec)) do
          local k = key(x[1], x[2])
          if same[k] then table.insert(same[k], x[1].id) else same[k] = { x[1].id } if known[k] == nil then x.key = k todo[#todo + 1] = x end end
        end
        local function look(part)
          if os.clock() > stop then return end
          local r = several(part)
          if r == base then for _, x in ipairs(part) do known[x.key] = false end
          elseif #part == 1 then known[part[1].key] = r or false
          else
            local half = math.floor(#part / 2)
            local one, two = {}, {}
            for i, x in ipairs(part) do table.insert(i <= half and one or two, x) end
            look(one) look(two)
          end
        end
        local size, i = c == "?" and 8 or 1, 1
        while i <= #todo do
          local part, did = {}, 0
          for k = i, math.min(#todo, i + size - 1) do part[#part + 1] = todo[k] end
          look(part)
          i = i + #part
          if c == "?" then
            for _, x in ipairs(part) do if known[x.key] then did = did + 1 end end
            if did == 0 then size = math.min(16, size * 2) elseif did * 3 > #part then size = 1 else size = math.max(1, math.floor(size / 2)) end
          end
        end
        for k, ids in pairs(same) do if known[k] then for _, id in ipairs(ids) do lines[#lines + 1] = "V\t" .. id .. "\t" .. known[k] end end end
        if os.clock() > stop then lines[#lines + 1] = "stop" break end
      else
        local off, on = spec:match("^=?([^|]*)|(.*)$")
        local rem, add = {}, {}
        for _, x in ipairs(read(off)) do rem[x[1]] = true end
        for _, x in ipairs(read(on)) do add[x[1]] = x[2] or 0 end
        local r = try(rem, add)
        if c == "=" then ref, base, known = { rem = rem, add = add }, r, {} end
        lines[#lines + 1] = "T\t" .. (r or "err")
      end
    end
  end)
  for i, g in ipairs(list) do g.includeInFullDPS = was[i] end
  if not ok then error(err, 0) end
  return table.concat(lines, "\n")
end

function engSupportWorth(which)
  local json = require("dkjson")
  local b = build()
  local only, found
  local again = which and which:match("^again:(.*)$")
  if which == "cost" or again then
    local asked
    if again then asked = {} for at in again:gmatch("[^,]+") do asked[at] = true end end
    local calc = b.calcsTab.calcs.getMiscCalculator(b)
    local quick = { fullDPSOnly = true }
    local base = calc(nil, true, quick).FullDPS or 0
    only, found = {}, { { base = base, ehp = 0 } }
    if base <= 0 then return json.encode(found) end
    local ok, err = pcall(function()
      for gi, group in ipairs(b.skillsTab.socketGroupList) do
        for k, gem in ipairs(group.enabled and group.gemList or {}) do
          local ge = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
          local at = gi .. "." .. k
          if gem.enabled and ge and ge.support and (not asked or asked[at]) then
            gem.enabled = false
            local fine, o = pcall(calc, nil, true, quick)
            gem.enabled = true
            local dps = fine and o.FullDPS or 0
            if asked then
              if fine then found[#found + 1] = { group = gi, at = at, support = gem.nameSpec or (gem.gemData and gem.gemData.name) or "?", id = gem.gemId, dps = dps } end
            elseif not fine or dps > base * 1.004 then only[gi] = only[gi] or {} only[gi][k] = true only.any = true end
          end
        end
      end
    end)
    if not ok then error(err, 0) end
    if asked or not only.any then return json.encode(found) end
    which = ""
  end
  local calcs, list, was = b.calcsTab.calcs, b.skillsTab.socketGroupList, b.mainSocketGroup
  local READ = { reach = { "AreaOfEffectRadiusMetres", "AreaOfEffectRadiusSecondaryMetres", "AreaOfEffectRadiusTertiaryMetres" }, lasts = { "Duration", "DurationSecondary", "DurationTertiary" }, speed = { "Speed" }, shots = { "ProjectileCount" }, cost = { "ManaCost", "LifeCost", "ESCost" }, cooldown = { "Cooldown" } }
  local function numbers(o)
    local r = {}
    for k, names in pairs(READ) do
      for i, n in ipairs(names) do
        local v = o[n]
        if v == nil and type(o.MainHand) == "table" then v = o.MainHand[n] end
        if type(v) == "number" and v > 0 and v < 1e9 then r[k .. (i > 1 and i or "")] = v end
      end
    end
    r.main = o.CombinedDPS or 0
    return r
  end
  local out, at = {}, {}
  local ok, err = pcall(function()
    for gi, group in ipairs(list) do
      local sups = {}
      if group.enabled and (not which or which == "" or tonumber(which) == gi) and (not only or only[gi]) then
        for k, gem in ipairs(group.gemList) do
          local ge = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
          if gem.enabled and ge and ge.support and (not only or only[gi][k]) then sups[#sups + 1], at[gem] = gem, gi .. "." .. k end
        end
      end
      if #sups > 0 then
        local act = group.mainActiveSkill
        b.mainSocketGroup = gi
        -- a Meta gem's supports work on the skills inside it: each of them is looked at
        local acts = {}
        for i = 1, math.min(4, math.max(1, #(group.displaySkillList or {}))) do acts[i] = i end
        if #acts < 2 then acts = { act or 1 } end
        for ai, a in ipairs(acts) do
          group.mainActiveSkill = a
          local calc = calcs.getMiscCalculator(b)
          local base = calc(nil, ai == 1)
          local sk = (group.displaySkillList or {})[a]
          local name = sk and sk.activeEffect and sk.activeEffect.grantedEffect.name or group.displayLabel or ""
          local now, all, ehp = numbers(base), base.FullDPS, base.TotalEHP
          if ai == 1 and not out[1] then out[1] = { base = all or 0, ehp = ehp or 0 } end
          for _, gem in ipairs(sups) do
            gem.enabled = false
            local fine, o = pcall(calc, nil, ai == 1)
            gem.enabled = true
            if fine then
              local e = { group = gi, at = at[gem], skill = name, support = gem.nameSpec or (gem.gemData and gem.gemData.name) or "?", id = gem.gemId, now = now, without = numbers(o) }
              if ai == 1 then e.dps, e.ehp = o.FullDPS or 0, o.TotalEHP or 0 end
              out[#out + 1] = e
            end
          end
        end
        group.mainActiveSkill = act
      end
    end
  end)
  b.mainSocketGroup = was
  if not ok then error(err, 0) end
  return json.encode(out)
end

return "ready"
