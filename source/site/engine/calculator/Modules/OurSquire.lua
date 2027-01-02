local data, minions = ...

minions.Squire = { name = "Squire", monsterTags = { "human", "humanoid" }, life = 0.1, armour = 0, evasion = 0, baseDamageIgnoresAttackSpeed = true, fireResist = 30, coldResist = 30, lightningResist = 30,
	chaosResist = 0, companionFireResist = 30, companionColdResist = 30, companionLightningResist = 30, companionChaosResist = 0, damage = 0.45, damageSpread = 0.2, attackTime = 1, attackRange = 6, accuracy = 1,
	critChance = 5, baseMovementSpeed = 37, spectreReservation = 50, companionReservation = 30, monsterCategory = "Humanoid", spawnLocation = { }, skillList = { }, modList = { } }

local SLOTS = { "Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots" }
local USES = { }
for _, name in ipairs(SLOTS) do USES[name] = true end
local ATTRS = { "Str", "Dex", "Int" }
local NO_WEAPON, SET_OFF = "Your Squire has no weapon", "What your Squire's Skills set off is not counted"
local standIns = { }

local function effectOf(gem) return gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect end
-- the Summon Squire whose sockets this group of gems is
local function squireOf(group)
	for _, gem in ipairs(group.gemList or { }) do
		local e = gem.enabled and effectOf(gem)
		if e and e.id == "SquireCompanionPlayer" then return gem end
	end
end
function ourSquireHolds(group, gem)
	local squire = squireOf(group)
	return squire and squire ~= gem or false
end

local function standIn(real)
	local e = standIns[real]
	if e then return e end
	local squire = data.skills.SquireCompanionPlayer
	e = { id = "Squire" .. real.id, name = "Squire: " .. real.name, description = real.description, color = real.color, castTime = 1, ourReal = real, minionList = { "Squire" },
		skillTypes = copyTable(squire.skillTypes), qualityStats = { }, altQualityStats = { }, levels = { }, statSets = { } }
	e.skillTypes[SkillType.HasReservation], e.skillTypes[SkillType.Meta] = nil, nil
	e.modSource = "Skill:" .. e.id
	for level, row in pairs(real.levels) do e.levels[level] = { levelRequirement = row.levelRequirement } end
	for i, set in ipairs(real.statSets) do
		e.statSets[i] = { label = set.label, statDescriptionScope = "skill_stat_descriptions", baseFlags = { minion = true }, baseMods = { }, stats = { }, constantStats = { }, levels = { },
			statMap = setmetatable({ _grantedEffect = e }, data.skillStatMapMeta) }
	end
	e.statMap = setmetatable({ _grantedEffect = e }, data.skillStatMapMeta)
	standIns[real] = e
	return e
end

function ourSquireSkill(env, group, gem, active, applyGemMods, yours)
	local squire = squireOf(group)
	if not squire or squire == gem or active.grantedEffect.support then return active end
	local wears = { }
	local set = env.build.itemsTab.itemSets[squire.skillMinionItemSet or 0]
	for _, name in ipairs(set and SLOTS or { }) do wears[name] = set[name] and env.build.itemsTab.items[set[name].selItemId] or nil end
	local real = { grantedEffect = active.grantedEffect, gemData = active.gemData, level = math.max((gem.level or 1) + (gem.corruptLevel or 0), 1), quality = gem.quality or 0, corrupted = active.corrupted,
		srcInstance = setmetatable({ }, { __index = gem }) }
	local his = new("ModList"):ModList()
	for _, name in ipairs(SLOTS) do if wears[name] then his:AddList(wears[name].modList or wears[name].slotModList[name == "Weapon 2" and 2 or 1]) end end
	applyGemMods(real, his:Tabulate("LIST", { }, "GemProperty"))
	local summon = { grantedEffect = effectOf(squire), gemData = squire.gemData, level = squire.level or 1, quality = squire.quality or 0, srcInstance = squire }
	applyGemMods(summon, yours)
	calcLib.validateGemLevel(summon)
	local said = calcLib.buildSkillInstanceStats(summon, summon.grantedEffect, summon.grantedEffect.statSets[1], env.useAltGemQualityStats)
	local has = { }
	for _, a in ipairs(ATTRS) do has[a] = said.additional_all_attributes or 0 end
	for _, g in ipairs(group.gemList) do
		if g ~= squire and g.enabled and g.gemData then
			local needs = { }
			for _, a in ipairs(ATTRS) do if (g.gemData["req" .. a] or 0) > 0 then needs[#needs + 1] = a end end
			for _, a in ipairs(needs) do has[a] = has[a] + (said.mercenary_companion_attributes_per_socketed_gem_of_attribute or 0) * (#needs == 1 and 2 or 1) end
		end
	end
	active.grantedEffect = standIn(active.grantedEffect)
	active.level, active.quality = real.level, 0
	active.ourSquire = { real = real, has = has, wears = wears, set = set, each = said["dynamic_minion_skills_used_in_8_seconds_damage_+%_final"] or 0 }
	return active
end

function ourSquireMinion(calcs, env, skill)
	local minion, own = skill.minion, skill.activeEffect.ourSquire
	local mode = env.mode == "CALCS" and "statSetCalcs" or "statSet"
	minion.level = math.max((env.build.characterLevel or 1) - 1, 1)
	minion.itemSet, minion.uses, minion.itemList = own.set, own.set and USES or nil, { }
	for name, item in pairs(own.wears) do minion.itemList[name] = item end
	local main, off = own.wears["Weapon 1"], own.wears["Weapon 2"]
	local armed = main and main.weaponData and main.weaponData[1]
	if armed then minion.weaponData1 = armed end
	minion.weaponData2 = off and off.weaponData and off.weaponData[2] or { }
	local effect = setmetatable({ [mode] = { index = skill.activeEffect[mode].index } }, { __index = own.real })
	local s = calcs.createActiveSkill(effect, skill.supportList, env, minion)
	local may = calcLib.canGrantedEffectSupportActiveSkill(data.skills.SquireCompanionSupport, s)
	calcs.buildActiveSkillModList(env, s)
	s.summonSkill, s.skillCfg.summonSkillName = skill, "Summon Squire"
	local flags = effect[mode].skillFlags
	local why = (s.skillTypes[SkillType.Triggered] or s.skillTypes[SkillType.InbuiltTrigger]) and SET_OFF or not may and "Your Squire cannot use this Skill" or not armed and s.skillTypes[SkillType.Attack] and NO_WEAPON or flags.disable and (s.disableReason or "Your Squire cannot use this Skill")
	if why then
		flags.disable, s.disableReason = true, why
		skill.activeEffect[mode].skillFlags.disable, skill.disableReason = true, why
	else
		flags.minion, flags.minionSkill, flags.haveMinion = true, true, true
	end
	s.skillData.damageEffectiveness = 1
	-- a Mark is on the enemy, whoever set it
	if s.skillTypes[SkillType.Mark] then s.skillData.enable = true end
	s.skillModList:NewMod("Damage", "MORE", own.each * math.max(1, env.modDB:Sum("BASE", nil, "Multiplier:OurSquireSkills")), "Different Skills used")
	s.skillModList:NewMod("Multiplier:OurWhirlHits", "BASE", env.modDB:Sum("BASE", nil, "Multiplier:OurWhirlHits"), "Config")
	for _, a in ipairs(ATTRS) do skill.skillModList:NewMod("MinionModifier", "LIST", { mod = modLib.createMod(a, "BASE", own.has[a], "Summon Squire") }, "Summon Squire") end
	minion.activeSkillList, minion.mainSkill = { s }, s
end

function ourSquireSays(env, dps)
	local state, lists, seen, used = nil, { { }, { }, { } }, { }, { }
	for _, s in ipairs(env.player.activeSkillList) do if s.activeEffect.ourSquire and s.disableReason ~= SET_OFF then used[s.activeEffect.grantedEffect.ourReal.name] = true end end
	for _, s in ipairs(env.player.activeSkillList) do
		if s.activeEffect.ourSquire then
			local why, name = s.disableReason, s.activeEffect.grantedEffect.ourReal.name
			state = why == NO_WEAPON and "none" or state or "armed"
			local n = (dps[s.activeEffect.grantedEffect.name] or 0) > 0 and why ~= SET_OFF and 1 or why == SET_OFF and 3 or why and why ~= NO_WEAPON and 2
			if n and not seen[n .. name] then
				seen[n .. name] = true
				lists[n][#lists[n] + 1] = n == 3 and used[name] and "the second hit of " .. name or name      -- (Molten Forge's anvil has its name)
			end
		end
	end
	return state and state .. "|" .. table.concat(lists[1], ", ") .. "|" .. table.concat(lists[2], ", ") .. "|" .. table.concat(lists[3], ", ") or nil
end
