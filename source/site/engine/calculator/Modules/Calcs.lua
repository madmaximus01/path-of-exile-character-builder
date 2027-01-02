-- the calculator
--
-- Module: Calcs
-- Manages the calculation system.
--
local pairs = pairs
local ipairs = ipairs
local t_insert = table.insert
local s_format = string.format
local m_min = math.min
local m_ceil = math.ceil

---@class Calcs
local calcs = require("Modules.CalcBase")
calcs.breakdownModule = "Modules/CalcBreakdown"
require("Modules.CalcSetup")
require("Modules.CalcPerform")
require("Modules.CalcActiveSkill")
require("Modules.CalcDefence")
require("Modules.CalcOffence")
require("Modules.CalcTriggers")

-- Get the average value of a table -- note this is unused
function math.average(t)
	local sum = 0
	local count = 0
	for k,v in pairs(t) do
		if type(v) == 'number' then
			sum = sum + v
			count = count + 1
		end
	end
	return (sum / count)
end

-- Print various tables to the console
local function infoDump(env)
	if env.modDB.parent then
		env.modDB.parent:Print()
	end
	env.modDB:Print()
	if env.minion then
		ConPrintf("=== Minion Mod DB ===")
		env.minion.modDB:Print()
	end
	ConPrintf("=== Enemy Mod DB ===")
	env.enemyDB:Print()
	local mainSkill = env.minion and env.minion.mainSkill or env.player.mainSkill
	ConPrintf("=== Main Skill ===")
	for _, skillEffect in ipairs(mainSkill.effectList) do
		ConPrintf("%s %d/%d", skillEffect.grantedEffect.name, skillEffect.level, skillEffect.quality)
	end
	ConPrintf("=== Main Skill Flags ===")
	ConPrintf("Mod: %s", modLib.formatFlags(mainSkill.skillCfg.flags, ModFlag))
	ConPrintf("Keyword: %s", modLib.formatFlags(mainSkill.skillCfg.keywordFlags, KeywordFlag))
	ConPrintf("=== Main Skill Mods ===")
	mainSkill.skillModList.parent:Print()
	mainSkill.skillModList:Print()
	ConPrintf("=== Main Skill Data ===")
	prettyPrintTable(mainSkill.skillData)
	ConPrintf("== Aux Skills ==")
	for i, aux in ipairs(env.auxSkillList) do
		ConPrintf("Skill #%d:", i)
		for _, skillEffect in ipairs(aux.effectList) do
			ConPrintf("  %s %d/%d", skillEffect.grantedEffect.name, skillEffect.level, skillEffect.quality)
		end
	end
	ConPrintf("== Output Table ==")
	prettyPrintTable(env.player.output)
end


---@class CalcOverride
---@field spec PassiveSpec?
---@field addNodes table<Node|number, boolean>? A set of passive nodes. Only keyed by node id for anointed nodes.
---@field removeNodes table<Node|number, boolean>? A set of passive nodes. Only keyed by node id for anointed nodes.
---@field repSlotName string? The name of the replaced item slot
---@field repItem Item?
---@field toggleFlask Item? Item object used as a table key.
---@field toggleCharm Item? Item object used as a table key.
---@field conditions string[]?
---@field extraJewelFuncs ModList?
---@field weaponSet integer?
---@field mainSocketGroup integer?
---@field skipWeaponSetContexts boolean?

-- Get calculator for other changes (adding/removing nodes, items, gems, etc)
---@param build Build
---@return fun(override?: CalcOverride, useFullDPS?: boolean, fastCalcOptions?: table, skipEHP?: boolean): Output calcFunc
---@return Output output
function calcs.getMiscCalculator(build)
	-- Run base calculation pass
	local env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB = calcs.initEnv(build, "CALCULATOR")
	env.ourDeep = ourShared or { } -- ours: tools/eng_hooks_gems.py
	calcs.perform(env)
	-- Capture per-skill Full DPS results and their input references during the base pass,
	-- so accelerated calls can reuse results for skills whose inputs are unchanged
	local fullDPSStore = { }
	local fullDPS = calcs.calcFullDPS(build, "CALCULATOR", {}, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = nil, fullDPSCache = { store = fullDPSStore, capture = true }})
	local usedFullDPS = #fullDPS.skills > 0
	if usedFullDPS then
		env.player.output.SkillDPS = fullDPS.skills
		env.player.output.FullDPS = fullDPS.combinedDPS
		env.player.output.FullDotDPS = fullDPS.TotalDotDPS
	end
	local fastEnv
	return function(override, useFullDPS, fastCalcOptions, skipEHP)
		if fastCalcOptions then
			if fastCalcOptions.fullDPSOnly and usedFullDPS and useFullDPS then
				-- The caller only reads the FullDPS roll-up (e.g. sorting gems by Full DPS), and
				-- calcFullDPS builds its own environments, so the main-skill pass can be skipped entirely.
				-- The base-pass cache store lets skills with unchanged inputs reuse their captured results.
				-- It only tracks skill inputs, so it is only valid for in-place gem changes without an override
				local fullDPSCache = not override and { store = fullDPSStore } or nil
				local fullDPS = calcs.calcFullDPS(build, "CALCULATOR", override, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = nil, fullDPSCache = fullDPSCache })
				return { SkillDPS = fullDPS.skills, FullDPS = fullDPS.combinedDPS, FullDotDPS = fullDPS.TotalDotDPS }
			end
			-- Accelerated pass for hot loops (e.g. gem dropdown DPS sorting): reuse the cached
			-- DBs and environment so unchanged state (tree, items, requirements - per the
			-- accelerate flags) is carried over instead of being rebuilt for every call.
			-- The first call builds the reusable environment from scratch, like calcFullDPS does.
			local accelerate = fastEnv and fastCalcOptions or nil
			fastEnv = calcs.initEnv(build, "CALCULATOR", override, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = fastEnv, accelerate = accelerate })
			fastEnv.override = override
			fastEnv.triggerSourceCache = {}
			fastEnv.ourDeep = { } fastEnv.triggerSourceCache.ourDeep = fastEnv.ourDeep -- ours: tools/eng_hooks_gems.py
			calcs.perform(fastEnv, fastCalcOptions.skipEHP)
			if useFullDPS ~= false and usedFullDPS then
				local fullDPS = calcs.calcFullDPS(build, "CALCULATOR", override, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = nil, triggerSourceCache = fastEnv.triggerSourceCache })
				fastEnv.player.output.SkillDPS = fullDPS.skills
				fastEnv.player.output.FullDPS = fullDPS.combinedDPS
				fastEnv.player.output.FullDotDPS = fullDPS.TotalDotDPS
			end
			return fastEnv.player.output
		end
		local env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB = calcs.initEnv(build, "CALCULATOR", override)
		env.triggerSourceCache = {}
		env.ourDeep = { } env.triggerSourceCache.ourDeep = env.ourDeep -- ours: tools/eng_hooks_gems.py
		calcs.perform(env, skipEHP)
		if useFullDPS ~= false and usedFullDPS then
			-- prevent upcoming calculation from using Cached Data and thus forcing it to re-calculate new FullDPS roll-up
			-- without this, FullDPS increase/decrease when for node/item/gem comparison would be all 0 as it would be comparing
			-- A with A (due to cache reuse) instead of A with B
			local fullDPS = calcs.calcFullDPS(build, "CALCULATOR", override, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = nil, triggerSourceCache = env.triggerSourceCache })
			env.player.output.SkillDPS = fullDPS.skills
			env.player.output.FullDPS = fullDPS.combinedDPS
			env.player.output.FullDotDPS = fullDPS.TotalDotDPS
		end
		return env.player.output
	end, env.player.output
end

-- Output fields harvested from each Full DPS calc pass; captured into plain snapshot
-- tables so that cached passes can be merged identically to freshly computed ones
local harvestFields = { "TotalDPS", "BleedDPS", "IgniteDPS", "BurningGroundDPS", "PoisonDPS", "CausticGroundDPS", "ImpaleDPS", "DecayDPS", "TotalDot", "CullMultiplier" }
for _, n in ipairs({ "OurSideDPS", "OurTotemIgniteDPS", "OurBloodASecond", "OurBloodHits", "OurBloodOfBlocks", "OurAnaemia" }) do harvestFields[#harvestFields + 1] = n end -- ours: tools/eng_hooks_gear.py
local function captureFields(output)
	local captured = { }
	for _, field in ipairs(harvestFields) do
		captured[field] = output[field]
	end
	captured.OurWhole = output.OurWhole -- ours: tools/eng_patch.py
	if output.GasCloudPoison then
		captured.GasCloudPoisonDPS, captured.PoisonDPS = captured.PoisonDPS, nil
	elseif output.NecroticPoison then
		captured.NecroticPoisonDPS, captured.PoisonDPS = captured.PoisonDPS, nil
	end
	return captured
end

local mergeStatsSpec = {
	{ key = "BleedDPS", target = "bleedDPS", mode = "max" },
	{ key = "IgniteDPS", target = "igniteDPS", mode = "max" },
	{ key = "BurningGroundDPS", target = "burningGroundDPS", mode = "max" },
	{ key = "PoisonDPS", target = "poisonDPS", mode = "max" },
	{ key = "GasCloudPoisonDPS", target = "gasCloudPoisonDPS", mode = "max" },
	{ key = "NecroticPoisonDPS", target = "necroticPoisonDPS", mode = "add", scaled = true },
	{ key = "CausticGroundDPS", target = "causticGroundDPS", mode = "max" },
	{ key = "ImpaleDPS", target = "impaleDPS", mode = "add", scaled = true },
	{ key = "DecayDPS", target = "decayDPS", mode = "add" },
	{ key = "OurSideDPS", target = "ourSideDPS", mode = "max" }, { key = "OurBloodASecond", target = "ourBlood", mode = "add", scaled = true }, { key = "OurBloodHits", target = "ourBloodHits", mode = "add", scaled = true }, { key = "OurBloodOfBlocks", target = "ourBloodOfBlocks", mode = "max" }, { key = "OurAnaemia", target = "ourAnaemia", mode = "max" }, { key = "OurTotemIgniteDPS", target = "igniteDPS", mode = "max" }, -- ours: tools/eng_hooks_gear.py
	{ key = "CullMultiplier", target = "cullingMulti", mode = "cull" },
}

-- Merge one captured calc pass into the Full DPS totals
local function mergeFullDPSPass(fullDPS, sources, pass)
	for _, actor in ipairs(pass.actors) do
		local out = actor.out
		if out.TotalDPS and out.TotalDPS > 0 then
			t_insert(fullDPS.skills, { ourGroup = pass.ourGroup, name = actor.name, dps = out.TotalDPS, count = actor.count, trigger = actor.trigger, skillPart = actor.skillPart })
			fullDPS.combinedDPS = fullDPS.combinedDPS + out.TotalDPS * actor.count
		end
		for _, stat in ipairs(mergeStatsSpec) do
			local value = out[stat.key]
			if value then
				if stat.mode == "max" then
					if value > fullDPS[stat.target] then
						fullDPS[stat.target] = value
						sources[stat.target] = actor.sourceName
					end
				elseif stat.mode == "add" then
					if value > 0 then
						fullDPS[stat.target] = fullDPS[stat.target] + value * (stat.scaled and actor.count or 1)
					end
				elseif stat.mode == "cull" and value > 1 and value > fullDPS[stat.target] then
					fullDPS[stat.target] = value
				end
			end
		end
		if out.OurWhole then fullDPS.ourWholes = fullDPS.ourWholes or { }; t_insert(fullDPS.ourWholes, out.OurWhole) end -- ours: tools/eng_patch.py
		if out.TotalDot and out.TotalDot > 0 and actor.dotScale then
			fullDPS.dotDPS = fullDPS.dotDPS + out.TotalDot * actor.dotScale
		end
	end
end

-- Tolerant modifier equality for the Full DPS input diff: mod tables are pointer-stable
-- across initEnv calls within one build revision, except for a few mods constructed per
-- pass (e.g. GemLevel, level-scaled support mods), which are compared structurally instead.
local function modsEqual(a, b)
	return a == b or (type(a) == "table" and type(b) == "table" and tableDeepEquals(a, b) and tableDeepEquals(b, a))
end
local function modListsEqual(refList, curList)
	if #refList ~= #curList then
		return false
	end
	for i = 1, #refList do
		if not modsEqual(refList[i], curList[i]) then
			return false
		end
	end
	return true
end

-- Capture the coupling surface of an environment: the state through which one skill's gems
-- can influence other skills' results - buffs/auras/curses each skill provides (buffList)
-- and exposure it can inflict. While this surface is unchanged, a skill whose own mod list
-- is unchanged must produce unchanged results.
local exposureElements = { "Fire", "Cold", "Lightning", "Chaos" }
local function captureCouplingSurface(env)
	local surface = { mods = { }, meta = { } }
	for _, skill in ipairs(env.player.activeSkillList) do
		local modList = skill.baseSkillModList
		for _, buff in ipairs(calcs.getSkillBuffs(env, skill, modList)) do
			surface.meta[#surface.meta + 1] = tostring(buff.type) .. "/" .. tostring(buff.name) .. (buff.remnantsAffectAllies and "/allyRemnants" or "")
			for _, mod in ipairs(buff.modList or { }) do
				surface.mods[#surface.mods + 1] = mod
			end
		end
		if modList then
			if modList:HasMod("FLAG", nil, "InflictExposure") then
				surface.meta[#surface.meta + 1] = "expoFlag"
			end
			for _, element in ipairs(exposureElements) do
				if modList:HasMod("BASE", nil, element .. "ExposureChance") then
					surface.meta[#surface.meta + 1] = "expo" .. element
				end
			end
		end
	end
	surface.metaStr = table.concat(surface.meta, ";")
	return surface
end
local function surfacesEqual(refSurface, curSurface)
	return refSurface.metaStr == curSurface.metaStr and modListsEqual(refSurface.mods, curSurface.mods)
end

local function getSocketGroupOverride(build, override, socketGroup)
	local skillOverride = copyTable(override or { }, true)
	skillOverride.weaponSet = socketGroup.usingSkillSet
	skillOverride.mainSocketGroup = isValueInArray(build.skillsTab.socketGroupList, socketGroup)
	return skillOverride
end

local function findActiveSkillInEnv(env, sourceSkill)
	for _, candidate in ipairs(env.player.activeSkillList) do
		if candidate.socketGroup == sourceSkill.socketGroup and candidate.activeEffect.srcInstance == sourceSkill.activeEffect.srcInstance
			and candidate.activeEffect.grantedEffect.id == sourceSkill.activeEffect.grantedEffect.id then
			return candidate
		end
	end
end

function calcs.calcFullDPS(build, mode, override, specEnv)
	local ourSets = { } -- ours: tools/eng_hooks_rest.py
	for _, group in ipairs(build.skillsTab.socketGroupList) do ourSets[group] = group.usingSkillSet end
	override = copyTable(override or { }, true)
	override.ourSet = false
	local fullEnv, cachedPlayerDB, cachedEnemyDB, cachedMinionDB = calcs.initEnv(build, mode, override, specEnv)
	fullEnv.triggerSourceCache = mode == "CALCULATOR" and (specEnv and specEnv.triggerSourceCache or {}) or nil
	local ourDeep = specEnv and specEnv.triggerSourceCache and specEnv.triggerSourceCache.ourDeep or ourShared or { } -- ours: tools/eng_hooks_gems.py
	local usedEnv = nil
	-- Optional per-skill result cache driven by input diffing (specEnv.fullDPSCache):
	-- with capture set, each skill's harvested results are stored in the cache store along
	-- with its input references (own mod list + the env's coupling surface); on later calls,
	-- a skill whose references are unchanged merges its cached results instead of recalculating
	local fullDPSCache = specEnv and specEnv.fullDPSCache
	local cacheStore = fullDPSCache and fullDPSCache.store
	local surfaceSame = false
	if cacheStore then
		local curSurface = captureCouplingSurface(fullEnv)
		if fullDPSCache.capture then
			cacheStore.snapshots = { }
			cacheStore.refs = { }
			cacheStore.surface = curSurface
		else
			surfaceSame = cacheStore.surface ~= nil and surfacesEqual(cacheStore.surface, curSurface)
		end
	end

	local fullDPS = {
		combinedDPS = 0,
		TotalDotDPS = 0,
		skills = { },
		poisonDPS = 0,
		gasCloudPoisonDPS = 0,
		necroticPoisonDPS = 0,
		ourSideDPS = 0, ourBlood = 0, ourBloodHits = 0, ourBloodOfBlocks = 0, ourAnaemia = 0, -- ours: tools/eng_hooks_gear.py
		causticGroundDPS = 0,
		impaleDPS = 0,
		igniteDPS = 0,
		burningGroundDPS = 0,
		bleedDPS = 0,
		decayDPS = 0,
		dotDPS = 0,
		cullingMulti = 0
	}


	local sources = { }
	local initialWeaponSet = fullEnv.weaponSet
	local initialActiveSkillList = fullEnv.player.activeSkillList

	for activeSkillIndex, sourceSkill in ipairs(initialActiveSkillList) do
		local activeSkill = sourceSkill
		if activeSkill.socketGroup and activeSkill.socketGroup.includeInFullDPS then
			local skillEnv = fullEnv
			local groupSet = activeSkill.socketGroup.usingSkillSet
			local crossSetSkill = groupSet ~= initialWeaponSet
			if groupSet ~= fullEnv.weaponSet then
				skillEnv = fullEnv.weaponSetEnvs and fullEnv.weaponSetEnvs[groupSet]
				if not skillEnv then
					skillEnv = calcs.initEnv(build, mode, getSocketGroupOverride(build, override, activeSkill.socketGroup))
				end
				skillEnv.triggerSourceCache = fullEnv.triggerSourceCache
			end
			activeSkill = findActiveSkillInEnv(skillEnv, sourceSkill) or activeSkill
			skillEnv.ourDeep, skillEnv.ourOneOfAll = ourDeep, true -- ours: tools/eng_hooks_gems.py
			local livingLightning = calcs.isLivingLightningSkill(activeSkill)
			local uuid = cacheStore and cacheSkillUUID(activeSkill, skillEnv)
			local canCacheSkill = not crossSetSkill and not livingLightning and not (activeSkill.triggeredBy or activeSkill.skillData.triggered or calcs.hasTriggerConfig(activeSkill))
			local cachedPasses
			if canCacheSkill and surfaceSame and activeSkill.baseSkillModList then
				local ref = cacheStore.refs[uuid]
				if ref and cacheStore.snapshots[uuid] and modListsEqual(ref, activeSkill.baseSkillModList) then
					cachedPasses = cacheStore.snapshots[uuid]
				end
			end
			local activeSkillCount, enabled
			if not cachedPasses then -- ours: tools/eng_patch.py
				activeSkillCount, enabled = calcs.getActiveSkillCount(activeSkill)
				if enabled and build.configTab.input.enemyIsBoss ~= "None" then
					local id = activeSkill.activeEffect.grantedEffect.id
					if ({ InfernalCryCorpseExplosionPlayer = 1, DoomBlastPlayer = 1, PowerSiphonPlayer = 1, BloodstalkerProjectilePlayer = 1, TriggeredInfernalEmpowermentExplosionPlayer = 1,
						TriggeredQuillburstPlayer = 1, TriggeredFieryDeathPlayer = 1, HeraldOfBloodPlayer = skillEnv.modDB:Sum("BASE", nil, "Multiplier:OurHeraldKills") == 0 and 1 or nil })[id] then enabled = false end
					if id == "LightningWarpPlayer" then -- or on a Ball Lightning
						enabled = false
						for _, other in ipairs(initialActiveSkillList) do if other.activeEffect.grantedEffect.id:match("^BallLightning") then enabled = true end end
					end
				end
				-- Source lookups exclude the skill being evaluated to prevent trigger loops.
				skillEnv.player.mainSkill = activeSkill
			end
			if cachedPasses then
				-- This skill's own mod list and the coupling surface are unchanged since the
				-- capture pass, so its results cannot have changed: merge the cached passes
				for _, pass in ipairs(cachedPasses) do
					mergeFullDPSPass(fullDPS, sources, pass)
				end
			elseif enabled and (not livingLightning or calcs.canTriggerLivingBolt(skillEnv, activeSkill)) then
				local ownRef
				if canCacheSkill and cacheStore and fullDPSCache.capture and activeSkill.baseSkillModList then
					-- Reference the skill's pre-perform mod list for later input diffing
					ownRef = { }
					for i, mod in ipairs(activeSkill.baseSkillModList) do
						ownRef[i] = mod
					end
				end
				calcs.perform(skillEnv, true)
				usedEnv = skillEnv
				-- Capture this pass's results into a plain snapshot, then merge it into the totals;
				-- the snapshot lets later calls reuse the results when this skill's inputs are unchanged
				local skillName = calcs.getActiveSkillDisplayName(activeSkill)
				local dotCanStack = activeSkill.activeEffect.statSet.skillFlags.DotCanStack
				do local limit = activeSkill.minion and activeSkill.minion.minionData.limit -- ours: tools/eng_patch.py
					local most = limit and usedEnv.player.output.ActiveMinionLimit or 0
					if (limit == "WolfLimit" or limit == "ActiveRavenousSwarmLimit") and activeSkillCount == 1 and most > 1 then activeSkillCount = most end
					if limit == "ActiveRagingSpiritLimit" and most > 0 and activeSkillCount > most then activeSkillCount = most end end
				if activeSkillCount == 1 and activeSkill.minion and activeSkill.minion.minionData.name == "Infernal Hound" then activeSkillCount = 1 + usedEnv.player.modDB:Sum("BASE", nil, "OurMoreHounds") end -- ours: tools/eng_patch.py
				do local own = usedEnv.player.mainSkill -- ours: tools/eng_patch.py
					local speed = usedEnv.minion and usedEnv.minion.output.Speed or 0
					if own.ourUses then activeSkillCount = speed > 0 and own.ourUses / speed or 0 elseif own.ourCount then activeSkillCount = own.ourCount end end
				local pass = { actors = { } }
				pass.ourGroup = sourceSkill.socketGroup -- ours: tools/eng_patch.py
				local minionOut
				if activeSkill.minion or usedEnv.minion then
					minionOut = captureFields(usedEnv.minion.output)
					local minionNamePrefix = (activeSkill.minion and activeSkill.minion.minionData.name..": ") or (usedEnv.minion and usedEnv.minion.minionData.name..": ") or ""
					t_insert(pass.actors, {
						out = minionOut,
						name = skillName,
						count = activeSkillCount,
						trigger = activeSkill.infoTrigger,
						skillPart = minionNamePrefix .. activeSkill.skillPartName,
						sourceName = skillName,
						dotScale = 1,
					})
					-- This is a fix to prevent Absolution spell hit from being counted multiple times when increasing minions count
					if activeSkill.activeEffect.grantedEffect.name == "Absolution" and skillEnv.modDB:Flag(false, "Condition:AbsolutionSkillDamageCountedOnce") then
						activeSkillCount = 1
						activeSkill.infoMessage2 = "Skill Damage"
					end
				end

				local playerOut = captureFields(usedEnv.player.output)
				local minionContributed = minionOut and minionOut.TotalDPS and minionOut.TotalDPS > 0
				t_insert(pass.actors, {
					out = playerOut,
					name = skillName,
					count = activeSkillCount,
					trigger = activeSkill.infoTrigger,
					skillPart = minionContributed and activeSkill.infoMessage2 or activeSkill.skillPartName,
					sourceName = skillName,
					dotScale = dotCanStack and activeSkillCount or 1,
				})
				mergeFullDPSPass(fullDPS, sources, pass)
				local ourPasses = { pass } -- ours: tools/eng_patch.py
				do
					local src, id = activeSkill.activeEffect.srcInstance, (activeSkill.activeEffect.grantedEffect.ourReal or activeSkill.activeEffect.grantedEffect).id
					local also = ({
						PoisonBurstArrowPlayer = { { 2, "poison" } }, ToxicGrowthPlayer = { { 2 } }, GasArrowPlayer = { { 2, "gas" } }, ToxicGrenadePlayer = { { 2, "gas" } },
						StormcallerArrowPlayer = { { 2 } }, PhantasmalArrowPlayer = { { 2 } }, ShieldChargePlayer = { { 2 } }, MoltenCrashPlayer = { { 2 } },
						FangsOfAgnarDividePlayer = { { 2 }, { 3 } }, RollingSlamPlayer = { { 2 }, { 3 } }, StormLancePlayer = { { 3 } },
						SpearfieldPlayer = { { 2 } }, CulturalBannerKalguurRunePlayer = { { 2, "every", "CulturalBannerKalguurPlayer" } },
						ExplosiveSpearPlayer = { { 2, "most" } }, EarthquakePlayer = { { 2 } },
						HollowFocusPlayer = { { 2, "every", "HollowFocusPlayer" } }, SandblastPlayer = { { 2 } },
						SnipePlayer = { { 2 } }, PerfectStrikePlayer = { { 2, "instead" } }, EarthshatterPlayer = { { 2, "cries" } },
						EssenceDrainPlayer = { { 2, "dot" } }, SoulrendPlayer = { { 2, "dot" } }, TornadoShotPlayer = { { 2, "dot" } }, VineArrowPlayer = { { 2, "dot" } }, BlazingVortexPlayer = { { 2, "dot" } },
						ConductiveRunesPlayer = { { 2 } }, ChayulasGraspPlayer = { { 2 } }, BonespearFieldPlayer = { { 2 } }, FungalTerrainPlayer = { { 2 } }, RapidAssaultPlayer = { { 2 } },
						FrozenLocusPlayer = { { 2, "asked", "OurLocusBroken" } },
					})[id] or ourAlso and ourAlso[id]
					if ourAlsoToo then also = ourAlsoToo(id, also) end
					local key = mode == "CALCS" and "statSetCalcs" or "statSet"
					if also and src and (not activeSkill.minion or activeSkill.activeEffect.ourSquire) and (not src[key] or (src[key][id] or 1) == 1) then
						local was, wasId = src[key], src[key] and src[key][id]
						src[key] = was or { }
						ourAlsoRun = true
						for _, part in ipairs(also) do
							src[key][id] = part[1]
							local env2 = calcs.initEnv(build, mode, getSocketGroupOverride(build, override, activeSkill.socketGroup))
							local ourPart = "part " .. id .. " " .. tostring(part[1]) .. " " .. cacheSkillUUID(activeSkill, env2)
							ourDeep[ourPart] = ourDeep[ourPart] or { }      -- (eng_hooks_gems.py)
							env2.ourDeep, env2.ourOneOfAll = ourDeep[ourPart], true
							local skill2 = findActiveSkillInEnv(env2, activeSkill)
							if skill2 then
								env2.player.mainSkill = skill2
								calcs.perform(env2, true)
								local raw, how = activeSkill.minion and env2.minion and env2.minion.output or env2.player.output, part[2]
								local out2 = captureFields(raw)
								if activeSkill.minion and (how == "cries" or how == "every" or how == "most") then
									out2 = { }
								elseif how == "poison" then
									out2 = { PoisonDPS = out2.PoisonDPS, TotalPoisonDPS = out2.TotalPoisonDPS }
								elseif how == "gas" then
									out2 = { GasCloudPoisonDPS = out2.GasCloudPoisonDPS }
								elseif how == "dot" then
									local up = skill2.infoTrigger and (raw.Speed or 0) > 0 and (raw.Duration or 0) > 0 and math.min(1, raw.Speed * raw.Duration) or 1
									out2 = { TotalDot = raw.TotalDot and raw.TotalDot * up }
								elseif how == "instead" then -- released with Perfect Timing: that hit in place of the first part's
									out2.TotalDPS = math.max(0, (out2.TotalDPS or 0) - (pass.actors[1].out.TotalDPS or 0))
								elseif how == "cries" and out2.TotalDPS then -- a pillar breaks when a Warcry is used near it: no more than were made, nor than stand at one time for each cry
									local cries = 0
									for _, other in ipairs(env2.player.activeSkillList) do
										if other.skillTypes[SkillType.Warcry] and not other.skillTypes[SkillType.Triggered] then
											local row = other.activeEffect.grantedEffect.levels[other.activeEffect.level] or { }
											if (row.cooldown or 0) > 0 then cries = cries + calcLib.mod(other.skillModList or other.baseSkillModList, other.skillCfg, "CooldownRecovery") / row.cooldown end
										end
									end
									local row = skill2.activeEffect.grantedEffect.statSets[1].levels[skill2.activeEffect.level] or { 9 }
									if (raw.Speed or 0) > 0 then out2.TotalDPS = out2.TotalDPS * math.min(1, row[1] * cries / raw.Speed) end
								elseif how == "asked" then
									if not skill2.skillModList:Flag(skill2.skillCfg, "Condition:" .. part[3]) then out2 = { } end
								elseif how and (raw.Speed or 0) > 0 and out2.TotalDPS then
									local rate = part[3]
									if how == "every" then -- the pace of the skill that makes them: its own interval, at its level and its recovery
										for _, other in ipairs(env2.player.activeSkillList) do
											if other.activeEffect.grantedEffect.id == rate and other.socketGroup == skill2.socketGroup then
												local rows = other.activeEffect.grantedEffect.statSets[1].levels
												local row = rows[other.activeEffect.level] or rows[20]
												rate = 1000 / row[1] * calcLib.mod(other.skillModList or other.baseSkillModList, other.skillCfg, "CooldownRecovery")
												break
											end
										end
										if type(rate) ~= "number" then rate = raw.Speed end
									elseif how == "most" then -- no more of them than its limit, each standing for the detonation time
										local most = skill2.skillModList:Sum("BASE", skill2.skillCfg, "OurDetonatorLimit")
										rate = most > 0 and (raw.DetonationTime or 0) > 0 and math.floor(most) / raw.DetonationTime or raw.Speed
									end
									if how ~= "most" or raw.Speed > rate then out2.TotalDPS = out2.TotalDPS * rate / raw.Speed end
								end
								local pass2 = { actors = { { out = out2, name = skillName, count = activeSkillCount, trigger = activeSkill.infoTrigger,
									skillPart = skill2.skillPartName, sourceName = skillName, dotScale = 1 } } }
								mergeFullDPSPass(fullDPS, sources, pass2)
								pass2.ourGroup = pass.ourGroup
								t_insert(ourPasses, pass2)
							end
						end
						ourAlsoRun = nil
						if was then was[id] = wasId else src[key] = nil end
					end
				end
				do local src, all = activeSkill.activeEffect.srcInstance, { ourMinionAlso and ourMinionAlso[activeSkill.activeEffect.grantedEffect.id] } -- ours: tools/eng_patch.py
					if src and src.ourCommandUse then t_insert(all, src.ourCommandUse) end
					for i, m in ipairs(activeSkill.minion and activeSkill.minion.activeSkillList or { }) do
						local burst = ourMinionBursts and ourMinionBursts[m.activeEffect.grantedEffect.id]
						if burst then t_insert(all, { i, burst }) end
					end
					local sets = mode == "CALCS" and "skillMinionSkillStatSetIndexLookupCalcs" or "skillMinionSkillStatSetIndexLookup"
					local key = mode == "CALCS" and "skillMinionSkillCalcs" or "skillMinionSkill"
					for _, two in ipairs(src and activeSkill.minion and all or { }) do
					local uses = (two.sets or (src[key] or 1) == 1) and two[2](skillEnv) or 0
					if uses > 0 then
						local was, wasSets = src[key], src[sets]
						src[key], src[sets] = two[1], two.sets or wasSets
						local env2 = calcs.initEnv(build, mode, getSocketGroupOverride(build, override, activeSkill.socketGroup))
						local ourPart = "minion " .. _ .. " " .. cacheSkillUUID(activeSkill, env2)
						ourDeep[ourPart] = ourDeep[ourPart] or { }      -- (eng_hooks_gems.py)
						env2.ourDeep, env2.ourOneOfAll = ourDeep[ourPart], true
						local skill2 = findActiveSkillInEnv(env2, activeSkill)
						if skill2 then
							env2.player.mainSkill = skill2
							calcs.perform(env2, true)
							local out2 = env2.minion and captureFields(env2.minion.output) or { }
							local speed = env2.minion and env2.minion.output.Speed or 0
							if two.cap then uses = m_min(uses, speed) end
							local pass2 = { actors = { { out = out2, name = skillName, count = speed > 0 and uses / speed or uses, skillPart = env2.minion and env2.minion.mainSkill.activeEffect.grantedEffect.name, sourceName = skillName, dotScale = 1 } } }
							mergeFullDPSPass(fullDPS, sources, pass2)
							pass2.ourGroup = pass.ourGroup
							t_insert(ourPasses, pass2)
						end
						src[key], src[sets] = was, wasSets
					end end end
				if cacheStore and fullDPSCache.capture and ownRef then
					cacheStore.snapshots[uuid] = ourPasses
					cacheStore.refs[uuid] = ownRef
				end

				local nextSkill
				for nextIndex = activeSkillIndex + 1, #initialActiveSkillList do
					local candidate = initialActiveSkillList[nextIndex]
					if candidate.socketGroup and candidate.socketGroup.includeInFullDPS then
						nextSkill = candidate
						break
					end
				end
				if nextSkill then
					if (skillEnv ~= fullEnv and fullEnv.weaponSetEnvs) or nextSkill.socketGroup.usingSkillSet ~= fullEnv.weaponSet then
						-- Per-set databases cannot be reused across a set transition, and a pass on
						-- the paired environment leaves its database dirty for the composed skill list.
						fullEnv, cachedPlayerDB, cachedEnemyDB, cachedMinionDB = calcs.initEnv(build, mode, getSocketGroupOverride(build, override, nextSkill.socketGroup))
					else
						local accelerationTbl = {
							nodeAlloc = true,
							requirementsItems = true,
							requirementsGems = true,
							skills = true,
							everything = true,
						}
						fullEnv, _, _, _ = calcs.initEnv(build, mode, nextSkill.socketGroup.usingSkillSet ~= initialWeaponSet and getSocketGroupOverride(build, override, nextSkill.socketGroup) or override --[[ ours: tools/eng_patch.py ]], { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = fullEnv, accelerate = accelerationTbl })
					end
				end
			end
		end
	end

	if fullDPS.ourWholes then ourWhole(fullDPS, fullDPS.ourWholes) end -- ours: tools/eng_patch.py
	-- Re-Add ailment DPS components
	fullDPS.TotalDotDPS = 0
	if fullDPS.bleedDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Bleed DPS", dps = fullDPS.bleedDPS, count = 1, source = sources.bleedDPS or "" })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.bleedDPS
	end
	if fullDPS.igniteDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Ignite DPS", dps = fullDPS.igniteDPS, count = 1, source = sources.igniteDPS or "" })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.igniteDPS
	end
	if fullDPS.burningGroundDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Burning Ground DPS", dps = fullDPS.burningGroundDPS, count = 1, source = sources.burningGroundDPS or "" })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.burningGroundDPS
	end
	if fullDPS.poisonDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Poison DPS", dps = fullDPS.poisonDPS, count = 1, source = sources.poisonDPS or "" })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.poisonDPS
	end
	if fullDPS.gasCloudPoisonDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Gas Cloud DPS", dps = fullDPS.gasCloudPoisonDPS, count = 1, source = sources.gasCloudPoisonDPS })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.gasCloudPoisonDPS
	end
	if fullDPS.necroticPoisonDPS > 0 then
		t_insert(fullDPS.skills, { name = "Necrotic Poison DPS", dps = fullDPS.necroticPoisonDPS, count = 1 })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.necroticPoisonDPS
	end
	if fullDPS.causticGroundDPS > 0 then
		t_insert(fullDPS.skills, { name = "Best Caustic Ground DPS", dps = fullDPS.causticGroundDPS, count = 1, source = sources.causticGroundDPS or "" })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.causticGroundDPS
	end
	if fullDPS.impaleDPS > 0 then
		t_insert(fullDPS.skills, { name = "Full Impale DPS", dps = fullDPS.impaleDPS, count = 1 })
		fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.impaleDPS
	end
	if fullDPS.decayDPS > 0 then
		t_insert(fullDPS.skills, { name = "Full Decay DPS", dps = fullDPS.decayDPS, count = 1 })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.decayDPS
	end
	if fullDPS.dotDPS > 0 then
		t_insert(fullDPS.skills, { name = "Full DoT DPS", dps = fullDPS.dotDPS, count = 1 })
		fullDPS.TotalDotDPS = fullDPS.TotalDotDPS + fullDPS.dotDPS
	end
	fullDPS.TotalDotDPS = m_min(fullDPS.TotalDotDPS, data.misc.DotDpsCap)
	fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.TotalDotDPS
	if fullDPS.ourSideDPS > 0 then -- ours: tools/eng_hooks_gear.py
		t_insert(fullDPS.skills, { name = "Damage beside your Skills", dps = fullDPS.ourSideDPS, count = 1 })
		fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.ourSideDPS
	end
	do local blood = m_min(fullDPS.ourBlood + fullDPS.ourBloodOfBlocks, math.max(fullDPS.combinedDPS - fullDPS.ourBloodHits, 0)) * fullDPS.ourAnaemia
		if blood > 0 then
			t_insert(fullDPS.skills, { name = "Corrupted Blood", dps = blood, count = 1 })
			fullDPS.combinedDPS = fullDPS.combinedDPS + blood
		end
	end
	if fullDPS.cullingMulti > 0 then
		fullDPS.cullingDPS = fullDPS.combinedDPS * (fullDPS.cullingMulti - 1)
		t_insert(fullDPS.skills, { name = "Full Culling DPS", dps = fullDPS.cullingDPS, count = 1 })
		fullDPS.combinedDPS = fullDPS.combinedDPS + fullDPS.cullingDPS
	end

	for group, set in pairs(ourSets) do group.usingSkillSet = set end -- ours: tools/eng_hooks_rest.py
	return fullDPS
end

-- ours (tools/eng_hooks_gems.py): is this skill left out of the working out? The question and its answer are noted
function calcs.ourOut(env, uuid)
	local out = env.limitedSkills ~= nil and env.limitedSkills[uuid] == true
	if env.ourAsked then env.ourAsked[uuid] = out end
	return out
end
-- what a working out asked is asked by the one that wanted it too, but for the skills that one left out itself
local function ourPass(env, asked, flags)
	if env.ourAsked then for uuid in pairs(asked) do if not (flags and flags[uuid]) then calcs.ourOut(env, uuid) end end end
end

-- Process active skill
function calcs.buildActiveSkill(env, mode, skill, targetUUID, limitedProcessingFlags)
	local ourDeep, ourKey = mode == "CALCULATOR" and env.ourDeep or nil, nil -- ours: tools/eng_hooks_gems.py
	if ourDeep then
		local has, flags = env.limitedSkills or { }, limitedProcessingFlags or { }
		targetUUID = targetUUID or cacheSkillUUID(skill, env)
		ourKey = targetUUID .. "|" .. (skill.socketGroup and "" or tostring(env.weaponSet) .. "," .. tostring(env.override and env.override.mainSocketGroup)) .. "|" .. tostring(next(has) ~= nil or next(flags) ~= nil)
		for _, had in ipairs(ourDeep[ourKey] or { }) do
			local same = true
			for uuid, out in pairs(had.asked) do if (has[uuid] == true or flags[uuid] == true) ~= out then same = false break end end
			if same then ourPass(env, had.asked, flags) GlobalCache.cachedData[mode][targetUUID] = had.data return end
		end
	end
	local socketGroup = skill.socketGroup
	local skillOverride = socketGroup and getSocketGroupOverride(env.build, env.override, socketGroup) or env.override
	if socketGroup and skillOverride.ourSet == nil then skillOverride.ourSet = env.ourSet end -- ours: tools/eng_hooks_rest.py
	local fullEnv, _, _, _ = calcs.initEnv(env.build, mode, skillOverride)
	fullEnv.ourDeep, fullEnv.ourAsked = ourDeep, ourDeep and { } or nil -- ours: tools/eng_hooks_gems.py
	fullEnv.buildBreakdown = false

	-- env.limitedSkills contains a map of uuids that should be limited in calculation
	-- this is in order to prevent infinite recursion loops
	fullEnv.limitedSkills = fullEnv.limitedSkills or {}
	for uuid, _ in pairs(env.limitedSkills or {}) do
		fullEnv.limitedSkills[uuid] = true
	end
	for uuid, _ in pairs(limitedProcessingFlags or {}) do
		fullEnv.limitedSkills[uuid] = true
	end

	targetUUID = targetUUID or cacheSkillUUID(skill, env)
	for _, activeSkill in ipairs(fullEnv.player.activeSkillList) do
		local activeSkillUUID = cacheSkillUUID(activeSkill, fullEnv)
		if activeSkillUUID == targetUUID then
			fullEnv.player.mainSkill = activeSkill
			calcs.perform(fullEnv, true)
			if ourKey then -- ours: tools/eng_hooks_gems.py
				ourDeep[ourKey] = ourDeep[ourKey] or { }
				t_insert(ourDeep[ourKey], { asked = fullEnv.ourAsked, data = GlobalCache.cachedData[mode][targetUUID] })
				ourPass(env, fullEnv.ourAsked, limitedProcessingFlags)
			end
			return
		end
	end
	ConPrintf("[calcs.buildActiveSkill] Failed to process skill: " .. skill.activeEffect.grantedEffect.name)
end

-- Build output for display in the side bar or calcs tab
function calcs.buildOutput(build, mode)
	-- Build output for selected main skill
	local env, cachedPlayerDB, cachedEnemyDB, cachedMinionDB = calcs.initEnv(build, mode)
	calcs.perform(env)

	local output = env.player.output

	-- Build output across all skills added to FullDPS skills
	local fullDPS = calcs.calcFullDPS(build, "CALCULATOR", {}, { cachedPlayerDB = cachedPlayerDB, cachedEnemyDB = cachedEnemyDB, cachedMinionDB = cachedMinionDB, env = nil })

	-- Add Full DPS data to main `env`
	env.player.output.SkillDPS = fullDPS.skills
	env.player.output.FullDPS = fullDPS.combinedDPS
	env.player.output.FullDotDPS = fullDPS.TotalDotDPS

	if mode == "MAIN" then
		for _, skill in ipairs(env.player.activeSkillList) do
			local uuid = cacheSkillUUID(skill, env)
			local group = skill.socketGroup
			-- Bare default attacks in the other set need no cost calculation until inspected.
			local deferred = group and group.source == "Default Attack" and #group.gemList == 1
				and not group.includeInFullDPS and group.usingSkillSet ~= env.weaponSet
			if not deferred and not GlobalCache.cachedData[mode][uuid] then
				calcs.buildActiveSkill(env, mode, skill, uuid)
			end
			if GlobalCache.cachedData[mode][uuid] and (not skill.triggeredBy or skill.triggeredBy.grantedEffect.id ~= "SupportBlasphemyPlayer") then
				output.EnergyShieldProtectsMana = env.modDB:Flag(nil, "EnergyShieldProtectsMana")
				for pool, costResource in pairs({["LifeUnreserved"] = "LifeCost", ["ManaUnreserved"] = "ManaCost", ["Rage"] = "RageCost", ["Ward"] = "WardCost", ["EnergyShield"] = "ESCost"}) do
					local cachedCost = GlobalCache.cachedData[mode][uuid].Env.player.output[costResource]
					if cachedCost then
						local totalPool = (output.EnergyShieldProtectsMana and costResource == "ManaCost" and output["EnergyShield"] or 0) + (output[pool] or 0)
						if totalPool < cachedCost then
							local rawPool = pool:gsub("Unreserved$", "")
							local reservation = GlobalCache.cachedData[mode][uuid].Env.player.mainSkill and GlobalCache.cachedData[mode][uuid].Env.player.mainSkill.skillData[rawPool .. "ReservedPercent"]
							-- Skill has both cost and reservation check if there's available pool for raw cost before reservation
							if not reservation or (reservation and (totalPool + m_ceil((output[rawPool] or 0) * reservation / 100)) < cachedCost) then
								if env.player.mainSkill and env.player.mainSkill.activeEffect.grantedEffect.name == skill.activeEffect.grantedEffect.name then
									output[costResource.."Warning"] = true
								end
								output[costResource.."WarningList"] = output[costResource.."WarningList"] or {}
								t_insert(output[costResource.."WarningList"], skill.activeEffect.grantedEffect.name)
							end
						end
						output.EternalLifeWarning = output.EternalLifeWarning or env.modDB:Flag(nil, "EternalLife") and costResource == "LifeCost" and cachedCost > 0 and output.EnergyShieldRecoveryCap > 0
					end
				end
				for pool, costResource in pairs({["LifeUnreservedPercent"] = "LifePercentCost", ["ManaUnreservedPercent"] = "ManaPercentCost"}) do
					local cachedCost = GlobalCache.cachedData[mode][uuid].Env.player.output[costResource]
					if cachedCost then
						if (output[pool] or 0) < cachedCost then
							output[costResource.."PercentCostWarningList"] = output[costResource.."PercentCostWarningList"] or {}
							t_insert(output[costResource.."PercentCostWarningList"], skill.activeEffect.grantedEffect.name)
						end
					end
				end
			end
		end

		output.ExtraPoints = env.modDB:Sum("BASE", nil, "ExtraPoints")
		output.WeaponSetPassivePoints = env.modDB:Sum("BASE", nil, "WeaponSetPassivePoints")
		output.PassivePointsToWeaponSetPoints = env.modDB:Sum("BASE", nil, "PassivePointsToWeaponSetPoints")

		local specCfg = {
			source = "Tree"
		}
		output["Spec:LifeInc"] = env.modDB:Sum("INC", nil, "Life")
		output["Spec:ManaInc"] = env.modDB:Sum("INC", specCfg, "Mana")
		output["Spec:ArmourInc"] = env.modDB:Sum("INC", specCfg, "Armour", "ArmourAndEvasion")
		output["Spec:EvasionInc"] = env.modDB:Sum("INC", specCfg, "Evasion", "ArmourAndEvasion")
		output["Spec:EnergyShieldInc"] = env.modDB:Sum("INC", specCfg, "EnergyShield")

		env.skillsUsed = { }
		for _, activeSkill in ipairs(env.player.activeSkillList) do
			for _, skillEffect in ipairs(activeSkill.effectList) do
				env.skillsUsed[skillEffect.grantedEffect.name] = true
			end
			if activeSkill.minion and activeSkill.minion.activeSkillList then
				for	_, activeSkill in ipairs(activeSkill.minion.activeSkillList) do
					env.skillsUsed[activeSkill.activeEffect.grantedEffect.id] = true
				end
			end
		end

		env.conditionsUsed = { }
		env.enemyConditionsUsed = { }
		env.minionConditionsUsed = { }
		env.multipliersUsed = { }
		env.enemyMultipliersUsed = { }
		env.perStatsUsed = { }
		env.enemyPerStatsUsed = { }
		env.tagTypesUsed = { }
		env.modsUsed = { }
		local function addTo(out, var, mod)
			-- Do not count Base mods as mods being actually used as they are only used as descriptors for mods
			if mod.source == "Base" then
				return
			end
			if not out[var] then
				out[var] = { }
			end
			t_insert(out[var], mod)
		end
		local function addVarTag(out, tag, mod)
			if tag.varList then
				for _, var in ipairs(tag.varList) do
					addTo(out, var, mod)
				end
			else
				addTo(out, tag.var, mod)
			end
		end
		local function addStatTag(out, tag, mod)
			if tag.varList then
				for _, var in ipairs(tag.statList) do
					addTo(out, var, mod)
				end
			elseif tag.stat then
				addTo(out, tag.stat, mod)
			end
		end
		local function addModTags(actor, mod)
			addTo(env.modsUsed, mod.name, mod)

			-- Imply enemy conditionals based on damage type
			-- Needed to preemptively show config options for elemental ailments
			for dmgType, conditions in pairs({["[fi][ig][rn][ei]t?e?"] = {"Ignited", "Burning"}, ["[cf][or][le][de]z?e?"] = {"Frozen"}}) do
				if mod.name:lower():match(dmgType) then
					for _, var in ipairs(conditions) do
						addTo(env.enemyConditionsUsed, var, mod)
					end
				end
			end

			for _, tag in ipairs(mod) do
				addTo(env.tagTypesUsed, tag.type, mod)
				if tag.type == "IgnoreCond" then
					break
				elseif tag.type == "Condition" then
					if actor == env.player then
						addVarTag(env.conditionsUsed, tag, mod)
					else
						addVarTag(env.minionConditionsUsed, tag, mod)
					end
				elseif tag.type == "ActorCondition" and tag.var then
					if tag.actor == "enemy" then
						addTo(env.enemyConditionsUsed, tag.var, mod)
					else
						addTo(env.conditionsUsed, tag.var, mod)
					end
				elseif tag.type == "Multiplier" or tag.type == "MultiplierThreshold" then
					if not tag.actor then
						if actor == env.player then
							addVarTag(env.multipliersUsed, tag, mod)
						end
					elseif tag.actor == "enemy" then
						addVarTag(env.enemyMultipliersUsed, tag, mod)
					end
				elseif tag.type == "PerStat" or tag.type == "StatThreshold" then
					if not tag.actor then
						if actor == env.player then
							addStatTag(env.perStatsUsed, tag, mod)
						end
					elseif tag.actor == "enemy" then
						addStatTag(env.enemyPerStatsUsed, tag, mod)
					end
				end
			end
		end
		for _, actor in ipairs({env.player, env.minion}) do
			for modName, modList in pairs(actor.modDB.mods) do
				for _, mod in ipairs(modList) do
					addModTags(actor, mod)
				end
			end
		end
		for _, activeSkill in pairs(env.player.activeSkillList) do
			for _, mod in ipairs(activeSkill.baseSkillModList) do
				addModTags(env.player, mod)
			end
			for _, mod in ipairs(activeSkill.skillModList) do
				addTo(env.modsUsed, mod.name, mod)
				for _, tag in ipairs(mod) do
					addTo(env.tagTypesUsed, tag.type, mod)
				end
			end
			if activeSkill.minion and activeSkill.minion.activeSkillList then
				for _, activeSkill in pairs(activeSkill.minion.activeSkillList) do
					for _, mod in ipairs(activeSkill.baseSkillModList) do
						addModTags(env.minion, mod)
					end
				end
			end
		end
		for modName, modList in pairs(env.enemyDB.mods) do
			for _, mod in ipairs(modList) do
				for _, tag in ipairs(mod) do
					if tag.type == "IgnoreCond" then
						break
					elseif tag.type == "Condition" then
						addVarTag(env.enemyConditionsUsed, tag, mod)
					elseif tag.type == "ActorCondition" and tag.var then
						if tag.actor == "enemy" or tag.actor == "player" then
							addTo(env.conditionsUsed, tag.var, mod)
						else
							addTo(env.enemyConditionsUsed, tag.var, mod)
						end
					elseif tag.type == "Multiplier" or tag.type == "MultiplierThreshold" then
						if not tag.actor then
							addVarTag(env.enemyMultipliersUsed, tag, mod)
						elseif tag.actor == "enemy" or tag.actor == "player" then
							addVarTag(env.multipliersUsed, tag, mod)
						end
					end
				end
			end
		end
--		ConPrintf("=== Cond ===")
--		ConPrintTable(env.conditionsUsed)
--		ConPrintf("=== Mult ===")
--		ConPrintTable(env.multipliersUsed)
--		ConPrintf("=== Minion Cond ===")
--		ConPrintTable(env.minionConditionsUsed)
--		ConPrintf("=== Enemy Cond ===")
--		ConPrintTable(env.enemyConditionsUsed)
--		ConPrintf("=== Enemy Mult ===")
--		ConPrintTable(env.enemyMultipliersUsed)
	elseif mode == "CALCS" then
		local buffList = { }
		local combatList = { }
		local curseList = { }
		if output.PowerCharges > 0 then
			t_insert(combatList, s_format("%d Power Charges", output.PowerCharges))
		end
		if output.AbsorptionCharges > 0 then
			t_insert(combatList, s_format("%d Absorption Charges", output.AbsorptionCharges))
		end
		if output.FrenzyCharges > 0 then
			t_insert(combatList, s_format("%d Frenzy Charges", output.FrenzyCharges))
		end
		if output.AfflictionCharges > 0 then
			t_insert(combatList, s_format("%d Affliction Charges", output.AfflictionCharges))
		end
		if output.EnduranceCharges > 0 then
			t_insert(combatList, s_format("%d Endurance Charges", output.EnduranceCharges))
		end
		if output.BrutalCharges > 0 then
			t_insert(combatList, s_format("%d Brutal Charges", output.BrutalCharges))
		end
		if output.SiphoningCharges > 0 then
			t_insert(combatList, s_format("%d Siphoning Charges", output.SiphoningCharges))
		end
		if output.ChallengerCharges > 0 then
			t_insert(combatList, s_format("%d Challenger Charges", output.ChallengerCharges))
		end
		if output.BlitzCharges > 0 then
			t_insert(combatList, s_format("%d Blitz Charges", output.BlitzCharges))
		end
		if build.calcsTab.mainEnv.multipliersUsed["InspirationCharge"] then
			t_insert(combatList, s_format("%d Inspiration Charges", output.InspirationCharges))
		end
		if output.GhostShrouds > 0 then
			t_insert(combatList, s_format("%d Ghost Shrouds", output.GhostShrouds))
		end
		if output.CrabBarriers > 0 then
			t_insert(combatList, s_format("%d Crab Barriers", output.CrabBarriers))
		end
		if build.calcsTab.mainEnv.multipliersUsed["BloodCharge"] then
			t_insert(combatList, s_format("%d Blood Charges", output.BloodCharges))
		end
		if build.calcsTab.mainEnv.multipliersUsed["SpiritCharge"] then
			t_insert(combatList, s_format("%d Spirit Charges", output.SpiritCharges))
		end
		if env.player.mainSkill.baseSkillModList:Flag(nil, "Cruelty") then
			t_insert(combatList, "Cruelty")
		end
		if env.modDB:Flag(nil, "Fortify") then
			t_insert(combatList, "Fortify")
		end
		if env.modDB:Flag(nil, "Onslaught") then
			t_insert(combatList, "Onslaught")
		end
		if env.modDB:Flag(nil, "UnholyMight") then
			t_insert(combatList, "Unholy Might")
		end
		if env.modDB:Flag(nil, "ChaoticMight") then
			t_insert(combatList, "Chaotic Might")
		end
		if env.modDB:Flag(nil, "Bloodwell") then
			t_insert(combatList, "Bloodwell")
		end
		if env.modDB:Flag(nil, "Tailwind") then
			t_insert(combatList, "Tailwind")
		end
		if env.modDB:Flag(nil, "Adrenaline") then
			t_insert(combatList, "Adrenaline")
		end
		if env.modDB:Flag(nil, "AlchemistsGenius") then
			t_insert(combatList, "Alchemist's Genius")
		end
		if env.modDB:Flag(nil, "HerEmbrace") then
			t_insert(combatList, "Her Embrace")
		end
		if env.modDB:Flag(nil, "LesserMassiveShrine") then
			t_insert(combatList, "Lesser Massive Shrine")
		end
		if env.modDB:Flag(nil, "LesserBrutalShrine") then
			t_insert(combatList, "Lesser Brutal Shrine")
		end
		if env.modDB:Flag(nil, "DiamondShrine") then
			t_insert(combatList, "Diamond Shrine")
		end
		if env.modDB:Flag(nil, "MassiveShrine") then
			t_insert(combatList, "Massive Shrine")
		end
		for name in pairs(env.buffs) do
			t_insert(buffList, name)
		end
		if env.modDB:Flag(nil, "Elusive") then
			t_insert(combatList, "Elusive")
		end
		table.sort(buffList)
		env.player.breakdown.SkillBuffs = { modList = { } }
		for _, name in ipairs(buffList) do
			for _, mod in ipairs(env.buffs[name]) do
				local value = env.modDB:EvalMod(mod)
				if value and value ~= 0 then
					t_insert(env.player.breakdown.SkillBuffs.modList, {
						mod = mod,
						value = value,
					})
				end
			end
		end
		env.player.breakdown.SkillDebuffs = { modList = { } }
		for name, modList in pairs(env.debuffs) do
			t_insert(curseList, name)
		end
		table.sort(curseList)
		for index, name in ipairs(curseList) do
			for _, mod in ipairs(env.debuffs[name]) do
				local value = env.enemy.modDB:EvalMod(mod)
				if value and value ~= 0 then
					t_insert(env.player.breakdown.SkillDebuffs.modList, {
						mod = mod,
						value = value,
					})
				end
			end
			local stackCount = env.debuffs[name]:Sum("BASE", nil, "Multiplier:"..name.."Stack")
			if stackCount > 0 then
				curseList[index] = name .. " (" .. stackCount .. " stack" .. (stackCount > 1 and "s" or "") .. ")"
			end
		end
		for _, slot in ipairs(env.curseSlots) do
			t_insert(curseList, slot.name)
			if slot.modList then
				for _, mod in ipairs(slot.modList) do
					local value = env.enemy.modDB:EvalMod(mod)
					if value and value ~= 0 then
						t_insert(env.player.breakdown.SkillDebuffs.modList, {
							mod = mod,
							value = value,
						})
					end
				end
			end
		end
		output.BuffList = table.concat(buffList, ", ")
		output.CombatList = table.concat(combatList, ", ")
		output.CurseList = table.concat(curseList, ", ")
		if env.minion then
			local buffList = { }
			local combatList = { }
			if output.Minion.PowerCharges > 0 then
				t_insert(combatList, s_format("%d Power Charges", output.Minion.PowerCharges))
			end
			if output.Minion.FrenzyCharges > 0 then
				t_insert(combatList, s_format("%d Frenzy Charges", output.Minion.FrenzyCharges))
			end
			if output.Minion.EnduranceCharges > 0 then
				t_insert(combatList, s_format("%d Endurance Charges", output.Minion.EnduranceCharges))
			end
			if env.minion.modDB:Flag(nil, "Fortify") then
				t_insert(combatList, "Fortify")
			end
			if env.minion.modDB:Flag(nil, "Onslaught") then
				t_insert(combatList, "Onslaught")
			end
			if env.minion.modDB:Flag(nil, "UnholyMight") then
				t_insert(combatList, "Unholy Might")
			end
			if env.minion.modDB:Flag(nil, "ChaoticMight") then
				t_insert(combatList, "Chaotic Might")
			end
			if env.minion.modDB:Flag(nil, "Tailwind") then
				t_insert(combatList, "Tailwind")
			end
			if env.minion.modDB:Flag(nil, "DiamondShrine") then
				t_insert(combatList, "Diamond Shrine")
			end
			if env.minion.modDB:Flag(nil, "MassiveShrine") then
				t_insert(combatList, "Massive Shrine")
			end
			for name in pairs(env.minionBuffs) do
				t_insert(buffList, name)
			end
			table.sort(buffList)
			env.minion.breakdown.SkillBuffs = { modList = { } }
			for _, name in ipairs(buffList) do
				for _, mod in ipairs(env.minionBuffs[name]) do
					local value = env.minion.modDB:EvalMod(mod)
					if value and value ~= 0 then
						t_insert(env.minion.breakdown.SkillBuffs.modList, {
							mod = mod,
							value = value,
						})
					end
				end
			end
			env.minion.breakdown.SkillDebuffs = env.player.breakdown.SkillDebuffs
			output.Minion.BuffList = table.concat(buffList, ", ")
			output.Minion.CombatList = table.concat(combatList, ", ")
			output.Minion.CurseList = output.CurseList
		end

		-- infoDump(env)
	end

	return env
end

return calcs
