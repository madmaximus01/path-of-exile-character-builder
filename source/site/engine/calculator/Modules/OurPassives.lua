-- What passives say that counted for nothing (27 Dec 2026: every line of every passive gone through one by one). tools/eng_patch.py copies
-- this file to Modules/OurPassives.lua. It is loaded twice, as items.lua is: at the end of rules.lua (the lines) and at the end of config.lua
-- (what a line leaves open: a setting, off or empty at first). Three kinds of line have no place in the calculator's maths and get rows of
-- their own on the page (headless.lua passiveRows): what you get each time something happens (each), sums of chances and sizes (total), and
-- how long something lasts (lasts). A line that can change no number of a build is in data/no_number.json, with the reason.
local part, L = ...

if part == "rules" then
	local mod, flag, special, names, none, of, ours, O = L.mod, L.flag, L.special, L.names, L.none, L.of, L.ours, L.O
	local bor = OR64
	local function when(var, neg) return { type = "Condition", var = var, neg = neg } end
	local function enemyIs(var) return { type = "ActorCondition", actor = "enemy", var = var } end
	local function onEnemy(m) return mod("EnemyModifier", "LIST", { mod = m }) end
	local function skill(kind) return { type = "SkillType", skillType = SkillType[kind] } end
	local ambush = when("Ambushing")
	-- (none(name) in rules.lua is called again with every line it reads: a name that counts now stays counted)
	local counted = {}
	setmetatable(O.noMaths, { __newindex = function(t, k, v) if not counted[k] then rawset(t, k, v) end end })
	local function counts(name) counted[name] = true O.noMaths[name] = nil end
	O.counts = counts

	-- The rules for gear (itemskills.lua, items2.lua) read some of the same lines, most as "it only makes a setting appear". What they count stays, beside ours;
	-- alone = ours is the whole of it. (O.gear: how many rules there were before those files')
	local gear = {}
	O.also = {}
	for i = (O.gear or #O.misread) + 1, #O.misread do gear[O.misread[i]] = true end
	local function take(text, alone)
		local low = text:lower()
		for i = #O.misread, 1, -1 do
			local p = O.misread[i]
			if gear[p] and low:match(p) then
				if special[p] and not alone then O.also[#O.also + 1] = { p, special[p] } end
				table.remove(O.misread, i) special[p] = nil
			end
		end
	end
	local function gives(text) for p in pairs(gear) do if special[p] and text:lower():match(p) then return true end end end
	-- A line by its own words, each number in it handed to f. Whatever read it before goes: most said "read, and counts for nothing"
	local function line(text, f, alone)
		local low = text:lower()
		take(text, alone)
		for p in pairs(special) do if low:match(p) then special[p] = nil end end
		for i = #O.misread, 1, -1 do if low:match(O.misread[i]) then table.remove(O.misread, i) end end
		local p, n = low:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0"):gsub("%d+%%%.%d+", "\1"):gsub("%d+", "\1"):gsub("\1", "([%%d%%.]+)")
		p = "^" .. p .. "$"
		local held = p:find("([%d%.]+)", 1, true) and type(f) == "function"
		ours(p, held and function(_, ...)
			local v = { ... }
			for i = 1, #v do v[i] = tonumber(v[i]) end
			return f(unpack(v))
		end or type(f) == "function" and f() or f)
	end
	O.line = line

	-- What you get each time something happens. what: "life%" (of the maximum), "life", "mana", "es", "rage"...; over: seconds it takes
	local function each(text, moment, ...)
		local gets = { ... }
		line(text, function(...)
			local out, v = {}, { ... }
			for i, g in ipairs(gets) do
				local lose = g:sub(1, 1) == "-"
				out[#out + 1] = mod("OurEach", "LIST", { when = moment, what = g:gsub("^%-", ""), n = (lose and -1 or 1) * (v[1] or 1), over = v[2], keyOfScaledMod = "n" })
				if g == "rage" then out[#out + 1] = flag("Condition:CanGainRage") end
			end
			return out
		end)
	end
	-- Sums the page shows as they are: ourTotals keeps their names, in the order of this file. from = what there is without the passive
	ourTotals = {}
	local function row(label, unit, from)
		for _, t in ipairs(ourTotals) do if t.label == label then t.from = t.from or from return t.name end end
		local name = "OurTotal:" .. label
		ourTotals[#ourTotals + 1] = { name = name, label = label, unit = unit, from = from }
		return name
	end
	local function total(text, label, unit, from, tag, less)
		local name = row(label, unit, from)
		line(text, function(n) return { mod(name, "BASE", (less and -1 or 1) * (n or 1), tag) } end)
	end
	-- ...of one of our names that rules.lua reads in several wordings
	local function named(name, kind, label, unit, from)
		counts(name)
		ourTotals[#ourTotals + 1] = { name = name, kind = kind, label = label, unit = unit, from = from }
	end
	-- How long something lasts. base = seconds without any passive; Skill Effect Duration goes for some of them too
	ourTotalRow = row
	ourLasts = {}
	local function lasts(name, label, base, effect) ourLasts[#ourLasts + 1] = { name = name, label = label, base = base, effect = effect } counts(name) end

	----------------------------------------------------------------------------------------------------------------------- each time
	each("Recover 10 Mana when you Kill an Enemy with a Critical Hit", "you kill with a Critical Hit", "mana")
	each("Recover 2% of maximum Life and Mana when you use a Warcry", "you use a Warcry", "life%", "mana%")
	each("Recover 3% of maximum Life for each Endurance Charge consumed", "you consume an Endurance Charge", "life%")
	each("Recover 3% of maximum Life on Killing a Bleeding Enemy", "you kill a Bleeding enemy", "life%")
	each("Recover 3% of maximum Life on Killing a Poisoned Enemy", "you kill a Poisoned enemy", "life%")
	each("Recover 2% of maximum Life when one of your Minions is Revived", "one of your Minions is Revived", "life%")
	each("Recover 3% of maximum Life when you create an Offering", "you create an Offering", "life%")
	each("Recover 50% of maximum Life when you Heavy Stun a Rare or Unique Enemy", "you Heavy Stun a Rare or Unique enemy", "life%")
	each("Recover 8% of maximum Life when you place a Banner", "you place a Banner", "life%")
	each("Recover 8% of maximum Mana when you place a Banner", "you place a Banner", "mana%")
	each("Recover 3% of maximum Life when you use a Mana Flask", "you use a Mana Flask", "life%")
	each("Recover 2% of maximum Mana on kill against enemies affected by Necrotic Poison", "you kill an enemy with Necrotic Poison", "mana%")
	each("Recover 5% of maximum Mana when a Charm is used", "a Charm is used", "mana%")
	each("Recover 50 Runic Ward when a Charm is used", "a Charm is used", "Runic Ward")
	each("Recover 3% of maximum Mana when you consume a Power Charge", "you consume a Power Charge", "mana%")
	each("Regenerate 3% of maximum Life over 1 second when Stunned", "you are Stunned", "life%")
	each("Lose 3% of maximum Life and Energy Shield when you use a Chaos Skill", "you use a Chaos Skill", "-life%", "-es%")
	each("Sacrifice 5% of maximum Energy Shield when you Cast a Spell", "you cast a Spell", "-es%")
	each("Gain 3 Rage when you kill a Bleeding Enemy", "you kill a Bleeding enemy", "rage")
	each("Gain 3 Rage when you summon a Totem", "you summon a Totem", "rage")
	each("Gain 8 Rage when you use a Life Flask", "you use a Life Flask", "rage")
	each("Gain 1 Rage when your Hit Ignites a target", "your Hit Ignites an enemy", "rage")
	-- (all of it: so what your full Rage gives)
	line("Consume all Rage when Shapeshifting to Human form to recover 1% of maximum life per Rage Consumed", function(n)
		return { mod("OurEach", "LIST", { when = "you turn back into a Human with full Rage", what = "life%", n = n, per = "MaximumRage", keyOfScaledMod = "n" }) } end)
	line("You Recoup 10% of damage taken by your Shades as Life", function(n) return { mod("OurEach", "LIST", { when = "your Shades have taken 1,000 Damage", what = "life", n = n * 10, over = 8, keyOfScaledMod = "n" }) } end)
	line("Remove Corrupted Blood equal to 2% of your maximum Life per second", function(n) return { mod("OurEach", "LIST", { when = "a second passes", what = "less Corrupted Blood on you%", n = n, keyOfScaledMod = "n" }) } end)

	----------------------------------------------------------------------------------------------------------------------- sums
	named("ExtraComboChance", "BASE", "Chance that a Hit builds one more Combo", "%")
	total("When you gain Combo, gain an additional Combo", "More Combo each time you gain some", "")
	total("Skills lose Combo 20% slower", "Combo is lost slower by", "%")
	named("RemnantChance", "BASE", "Chance of one more Remnant", "%")
	named("RemnantPickupRange", "INC", "Remnants are collected from further away", "%")
	named("GloryGeneration", "INC", "More Glory for all Skills", "%")
	names["glory generation for banner skills"] = "OurBannerGlory"
	for _, text in ipairs({ "10% Chance to build an additional Combo on Hit", "10% chance to create an additional Remnant", "Remnants can be collected from 30% further away", "15% increased Glory generation",
		"15% increased Glory generation for Banner Skills", "Attacks have 10% chance to Maim on Hit", "10% chance to Hinder Enemies on Hit with Spells", "+1 to Shade Limit",
		"Shades have 15% increased maximum Life", "15% increased Sand Disk Travel Distance", "30% reduced Sand Disk Travel Distance", "15% increased Shade duration", "10% increased Archon Buff duration", "10% increased Pin Duration",
		"20% increased Electrocution Duration", "+1 to maximum number of Elemental Infusions", "+1 to maximum Cold Infusions", "100% increased Armour Break Duration",
		"Archon recovery period expires 10% faster", "Projectiles have 25% chance to Fork if you've dealt a Melee Hit in the past eight seconds" }) do take(text) end      -- (named below and in rules.lua)
	named("OurBannerGlory", "INC", "More Glory for Banner Skills", "%")
	line("Body Armour grants 60% increased Glory generation", function(n) return { mod("GloryGeneration", "INC", n, { type = "ItemCondition", itemSlot = "Body Armour", rarityCond = "NORMAL" }) } end)
	do
		local second = row("Glory your Skills gain each second by themselves", "")
		line("Skills which require Glory generate 5 Glory every 2 seconds", function(n, s) return { mod(second, "BASE", n / s) } end)
		line("Skills gain 1 Glory every 2 seconds for each Rare or Unique monster in your Presence", function(n, s) return { mod(second, "BASE", n / s, enemyIs("RareOrUnique")) } end)
	end
	total("Banners gain 5 Glory per second", "Glory your Banners gain each second", "")
	total("Skills gain 1 Glory when you use a Boosted Skill", "Glory for each Boosted Skill you use", "")
	total("Generate 1 Glory when you kill an enemy", "Glory for each kill", "")
	total("Skills have a 15% chance to not consume Glory", "Chance that a Skill keeps its Glory", "%")
	line("Skills can store up to double their maximum Glory", { mod(row("Most Glory a Skill can hold", "%", 100), "BASE", 100) })
	total("When a Banner expires, recover 15% of the Glory required for that Banner", "Glory you get back when a Banner ends", "%")
	named("FissureBranchChance", "BASE", "More branches of a Fissure, on average", "") ourTotals[#ourTotals].div = 100
	line("Fissures Branch an additional time", { mod("FissureBranchChance", "BASE", 100) })
	line("10% Surpassing chance for Fissures to Branch an additional time", function(n) return { mod("FissureBranchChance", "BASE", n) } end)
	named("SlowMagnitude", "INC", "Your Slows are stronger", "%")
	-- (a Slow is Chill here: how much slower the enemy hits)
	line("Debuffs you inflict have 10% increased Slow Magnitude", function(n) return { mod("SlowMagnitude", "INC", n), onEnemy(mod("SlowEffectOnSelf", "INC", n)) } end)
	named("MaimChance", "BASE", "Chance to Maim", "%")
	for _, x in ipairs({ "Bleeding", "Poisoned" }) do line("10% chance for Attacks to Maim on Hit against " .. x .. " Enemies", function(n) return { mod(row("Chance of your Attacks to Maim a " .. x .. " enemy", "%"), "BASE", n) } end) end
	total("50% chance to Knock Back Bleeding Enemies with Hits", "Chance to Knock Back Bleeding enemies", "%")
	-- Chances of a Hit; what each does to the enemy has its setting
	named("BlindChance", "BASE", "Chance to Blind", "%")
	named("DazeChance", "BASE", "Chance to Daze", "%")
	named("DebilitateChance", "BASE", "Chance to Debilitate", "%")
	-- "while you have a Ruby and a Sapphire socketed in your tree" (ourEarly looks which are)
	for _, a in ipairs({ "Ruby", "Emerald", "Sapphire" }) do for _, b in ipairs({ "Ruby", "Emerald", "Sapphire" }) do if a ~= b then
		local both = " while you have a" .. (a == "Emerald" and "n " or " ") .. a .. " and a" .. (b == "Emerald" and "n " or " ") .. b .. " socketed in your tree"
		local x, y = when("OurTree" .. a), when("OurTree" .. b)
		line("Blind Enemies on Hit" .. both, { mod("BlindChance", "BASE", 100, x, y) })
		line("Debilitate Enemies on Hit" .. both, { mod("DebilitateChance", "BASE", 100, x, y) })
		line("Inflict Elemental Exposure on Hit" .. both, { mod(row("Chance to inflict Elemental Exposure", "%"), "BASE", 100, x, y), flag("OurTreeExposure", x, y) })
	end end end
	named("HinderChance", "BASE", "Chance to Hinder", "%")
	named("ForkChance", "BASE", "Chance that a Projectile Forks", "%")
	total("Projectiles have 30% chance for an additional Projectile when Forking", "Chance of one more Projectile on a Fork", "%")
	named("CrushChance", "BASE", "Chance to Crush", "%")
	total("Boosted Skills have a 50% chance to Intimidate on hit", "Chance that a Boosted Skill Intimidates", "%")
	named("ShadeLimit", "BASE", "Shades you can have", "", 3)
	named("ShadeLife", "INC", "More Life of your Shades", "%")
	total("20% chance to gain a Power Charge when your Shades die", "Chance of a Power Charge when a Shade dies", "%")
	total("+1 to Buried Blade Limit", "More Buried Blades", "")
	named("DecayEffect", "INC", "More Decay", "%")
	total("Enemies you Kill inflict 20% of their Decay on another enemy within 3 metres", "Decay passed on when an enemy dies", "%")
	named("SandDiskDistance", "INC", "Your Sand Disks fly further", "%")
	named("TotemPlacementRange", "INC", "Totems can be placed further away", "%")
	total("Totems Regenerate 2% of maximum Life per second", "Life your Totems regenerate each second", "% of theirs")
	total("Offerings have 30% increased Maximum Life", "Life of your Offerings", "%", 100)
	total("Offerings have 30% reduced Maximum Life", "Life of your Offerings", "%", 100, nil, true)
	total("25% reduced Armour Break taken", "Armour enemies break off you", "%", 100, nil, true)
	total("30% increased Flask Charges gained on kill from High Alert Enemies", "More Flask Charges from enemies on High Alert", "%")
	total("Your Heavy Stun buildup empties 50% faster", "Your Heavy Stun buildup empties faster", "%")
	line("Your Heavy Stun buildup empties 50% faster if you've successfully Parried Recently", function(n) return { mod(row("Your Heavy Stun buildup empties faster", "%"), "BASE", n, when("OurParriedRecently")) } end)
	line("Hits taken while Sprinting only cause 35% Heavy Stun buildup", function(n) return { mod(row("Heavy Stun buildup from Hits while you Sprint", "%", 100), "BASE", n - 100) } end)
	total("4% chance that if you would gain Rage on Hit, you instead gain up to your maximum Rage", "Chance that a Hit fills your Rage", "%")
	total("7% chance to Avoid Death from Hits", "Chance to live through a Hit that would kill you", "%")
	total("Skills have 10% chance to not remove Charges but still count as consuming them", "Chance that a consumed Charge stays", "%")
	total("Skills have 20% chance to not remove Elemental Infusions but still count as consuming them", "Chance that a consumed Infusion stays", "%")
	total("5% chance when collecting an Elemental Infusion to gain an additional Elemental Infusion of the same type", "Chance of one more Infusion of the same type", "%")
	total("When collecting an Elemental Infusion, gain another different Elemental Infusion", "Other Infusions with each one you collect", "")
	total("30% chance to gain a random Elemental Infusion when you use a Mana Flask", "Chance of an Infusion with a Mana Flask", "%")
	for _, c in ipairs({ { "a", "Power" }, { "a", "Frenzy" }, { "an", "Endurance" } }) do
		total("10% chance when you gain " .. c[1] .. " " .. c[2] .. " Charge to gain an additional " .. c[2] .. " Charge", "Chance of one more " .. c[2] .. " Charge", "%")
		total("10% chance that if you would gain " .. c[2] .. " Charges, you instead gain up to your maximum number of " .. c[2] .. " Charges", "Chance that a " .. c[2] .. " Charge fills them all", "%")
		total("10% chance that if you would gain " .. c[2] .. " Charges, you instead gain up to maximum " .. c[2] .. " Charges", "Chance that a " .. c[2] .. " Charge fills them all", "%")
	end
	line("Grants Thaumaturgical Dynamism", { mod(row("Charges you gain by yourself each minute", ""), "BASE", 12) })      -- (keyword help: "once every five seconds")
	total("Regenerate 3 Darkness per second", "Darkness you regenerate each second", "")
	do
		local name = row("Shadowcloak from a Darkness Remnant", "")
		line("Darkness Remnants you create also grant 5 Shadowcloak", function(n) return { mod(name, "BASE", n), mod("OurPreMitigation", "BASE", 1, of("OurShadowcloak")) } end)
	end
	line("Echoed Spells have 25% increased Area of Effect", function(n) return { mod(row("Bigger area of your Echoed Spells", "%"), "BASE", n) } end)
	total("Slam Skills you use yourself have 30% increased Aftershock Area of Effect", "Bigger area of your Aftershocks", "%")
	line("Dagger Skills have 20% chance to double number of Projectiles fired", function(n) return { mod(row("Chance to fire twice the Projectiles", "%"), "BASE", n, nil, ModFlag.Dagger) } end)
	total("Critical Hits Break 25% increased Armour", "More Armour broken by your Critical Hits", "%")
	total("Plants have a 20% chance to immediately Overgrow", "Chance that a Plant Overgrows at once", "%")
	total("5% Surpassing chance per monster Power for Freeze you inflict to be Consumable +1 time before being removed", "Chance per monster Power that a Freeze can be Consumed once more", "%")
	total("Freeze you inflict can be Consumed +1 times before being removed", "More times a Freeze can be Consumed", "")
	total("25% chance on Consuming a Shock on an Enemy to reapply it", "Chance that a Consumed Shock comes back", "%")
	total("50% chance to not destroy Corpses when Consuming them", "Chance that a Consumed Corpse stays", "%")
	named("ImpaleStacksMax", "BASE", "Impales an enemy can hold", "", 20) ourTotals[#ourTotals].base = 20      -- (the calculator starts from the first game's 5: eng_hooks_gear.py makes it the 20 of the keyword help)
	-- "Limit": the skill that is shown. the calculator has it in its maths for a skill whose limit slows it down (Earthquake)
	for text, tag in pairs({ ["Orb Skills have +1 to Limit"] = "Orb", ["Fissure Skills have +1 to Limit"] = "CreatesFissure" }) do
		line(text, function(n) return { mod("SkillLimit", "BASE", n, skill(tag)), mod(row("More of this Skill out at once", ""), "BASE", n, skill(tag)) } end)
	end
	line("+2 to Limit for Elemental Skills", function(n)
		local el = { type = "SkillType", skillTypeList = { SkillType.Fire, SkillType.Cold, SkillType.Lightning } }
		return { mod("SkillLimit", "BASE", n, el), mod(row("More of this Skill out at once", ""), "BASE", n, el) }
	end)
	total("10% reduced additional Life Loss from Corrupted Blood", "Life that Corrupted Blood makes you lose beside", "% of the usual", 100, nil, true)
	line("15% increased Magnitude of Jagged Ground you create", function(n) return { mod(row("Your Jagged Ground slows enemies by", "%", 40), "BASE", 0.4 * n) } end)      -- (keyword help: 40%)
	line("Your Blood Ground applies Blood Fever on enemies, causing them to gain 2% of their maximum Life as Corrupted Blood per second", function(n)
		return { mod(row("Corrupted Blood each second on an enemy on your Blood Ground", "% of its Life"), "BASE", n) } end)
	line("Leeching Life from your Hits causes your Companion to also Leech the same amount of Life", { flag("OurCompanionLeech"), mod(row("Of the Life your Hits Leech, your Companion gets as well", "%"), "BASE", 100) })
	-- Molten Fissures: an Aftershock of each every 4 seconds, and one with a Warcry (headless.lua works out what it hits for)
	line("Your Molten Fissures Aftershock every 4 seconds", function(n) return { mod("OurFissureEvery", "BASE", n) } end)
	line("Your Warcries cause your Molten Fissures to Aftershock", { mod("OurEach", "LIST", { when = "you use a Warcry", what = "aftershock", n = 1, keyOfScaledMod = "n" }) })
	-- (keyword help: "stores 20% of the Pre-mitigation Physical Hit damage", 10 at most on an enemy)
	line("Hits from your Sand Disks inflict 1 Wind Blade", function(n) return { mod("OurWindBlades", "BASE", n) } end)

	----------------------------------------------------------------------------------------------------------------------- how long
	-- (seconds without a passive: the game's keyword help of each)
	lasts("ArchonDuration", "An Archon Buff", 10)
	lasts("ArmourBreakDuration", "Fully Broken Armour", 15)
	lasts("BlindDuration", "Blind", 4)
	lasts("DazeDuration", "Daze", 8)
	lasts("EnemyElectrocuteDuration", "Electrocution", 5)
	lasts("HinderDuration", "Hinder", 4)
	lasts("JaggedGroundDuration", "Jagged Ground", 4)
	lasts("PinDuration", "Pin", 3)
	lasts("ShadeDuration", "A Shade", 6, true)
	lasts("OurPuppetDuration", "A stack of Puppet Master", 8)
	lasts("OurParriedSeconds", "Parried", 2)
	line("25% increased Duration of each Puppet Master stack", function(n) return { mod("OurPuppetDuration", "INC", n) } end)
	line("Parried Debuff lasts for an additional +1 second", function(n) return { mod("OurParriedSeconds", "BASE", n) } end)
	line("Banner Buffs linger on you for 2 seconds after you leave the Area", function(n) return { mod("OurBannerLinger", "BASE", n) } end) lasts("OurBannerLinger", "A Banner's Buff after you leave it", 0)
	line("Adaptations have a duration of 5 seconds", function(n) return { mod("OurAdaptationLasts", "BASE", n) } end) lasts("OurAdaptationLasts", "An Adaptation", 0)
	line("Totems die 6 seconds after their Life is reduced to 0", function(n) return { mod("OurTotemDies", "BASE", n) } end) lasts("OurTotemDies", "A Totem that has lost its Life", 0)
	line("Intimidate enemies in your Presence on kill", { mod("OurIntimidateLasts", "BASE", 4) }) lasts("OurIntimidateLasts", "Intimidate after your kill", 0)
	line("Enemies you Heavy Stun while Shapeshifted are Intimidated for 6 seconds", function(n)
		return { onEnemy(flag("Condition:Intimidated", when("HeavyStunned"), { type = "ActorCondition", actor = "enemy", var = "Shapeshifted" })) } end)
	line("200% faster start of inherent Rage loss", function(n) return { mod("OurRageFade", "INC", -100 * n / (100 + n)) } end) lasts("OurRageFade", "Rage without gaining any, before it fades", 4)
	-- the pause after an Archon Buff: 20 seconds, shorter or longer, or none
	for _, k in ipairs({ { "faster", 1 }, { "slower", -1 } }) do line("Archon recovery period expires 25% " .. k[1], function(n) return { mod("ArchonRecoverySpeed", "INC", k[2] * n) } end) end
	counts("ArchonRecoverySpeed") counts("ArchonNoRecovery")
	line("20% increased Armour Break Duration", function(n) return { mod("ArmourBreakDuration", "INC", n) } end)

	----------------------------------------------------------------------------------------------------------------------- your damage
	-- (a second one at once or later: twice the damage of that one, so the chance is the average)
	line("Fragments have a 20% chance to Detonate a second time", function(n) return { mod("DPS", "MORE", n, skill("Fragment")) } end)
	line("Fragment Skills have 30% increased Detonation Time", function(n) return { mod("DetonationTime", "INC", n, skill("Fragment")) } end)
	line("Fragment Skills have 30% reduced Detonation Time", function(n) return { mod("DetonationTime", "INC", -n, skill("Fragment")) } end)
	line("Fragment Skills have 10% increased Area of Effect per second of Detonation Time", function(n) return { mod("AreaOfEffect", "INC", n, skill("Fragment"), { type = "PerStat", stat = "DetonationTime" }) } end)
	-- a Repeat is the whole Hit again from one use, and "Skills take 5% longer to perform for each time they Repeat. Triggered, Instant and
	-- Channelling skills cannot Repeat" (keyword help). Which are Repeatable: the gem's own tags say it. (the calculator's own RepeatCount is the first game's: more uses, no more damage)
	local once = { type = "SkillType", skillTypeList = { SkillType.Instant, SkillType.Channel, SkillType.Triggered, SkillType.NonRepeatable }, neg = true }
	local those = { type = "SkillName", skillNameList = { } }
	for _, gem in pairs(data.gems) do if (gem.tagString or ""):find("Repeatable", 1, true) then table.insert(those.skillNameList, gem.name) end end
	table.sort(those.skillNameList)
	line("Repeatable Attacks have 20% chance to Repeat an additional time", function(n) return { mod("DPS", "MORE", n, nil, ModFlag.Attack, 0, once, those), mod("SkillAttackTime", "MORE", n * 0.05, nil, ModFlag.Attack, 0, once, those) } end, true)
	line("Repeatable Spells have 20% chance to Repeat an additional time", function(n) return { mod("DPS", "MORE", n, nil, ModFlag.Spell, 0, once, those), mod("Speed", "MORE", 100 / (1 + n * 0.0005) - 100, nil, ModFlag.Cast, 0, once, those) } end, true)
	-- an Echo "deals 50% less damage"
	line("Cascadable Spells have 20% chance to Echo", function(n) return { mod("DPS", "MORE", n, nil, ModFlag.Spell, 0, skill("Cascadable")) } end, true)      -- (keyword help: the same place again after a delay. Only an Echo by a clone of you deals half)
	line("Sword Skills used from Ready Stance have 20% chance to be Echoed", function(n) return { mod("DPS", "MORE", n / 2, nil, ModFlag.Sword, 0, when("OurFromReady")) } end, true)
	line("Consuming Redblade-Forged causes a Forged Mirage to Echo the Strike", { mod("DPS", "MORE", 50, nil, ModFlag.Attack, 0, skill("Strike"), when("OurRedbladeForged")) })
	-- Shades Echo an Ambushing melee Attack at half damage. "Damage with Shades" adds to the increases of their part only: n Shades are n/2 of
	-- your Hit, so of all the damage together they are (n/2) / (1 + n/2)
	local function shares(name, kind, num)
		local out = {}
		for i = 1, 8 do out[i] = mod(name, kind, num * (i / 2) / (1 + i / 2), nil, bor(ModFlag.Attack, ModFlag.Melee), 0, ambush, { type = "MultiplierThreshold", var = "OurShadesEcho", threshold = i, equals = true }) end
		return out
	end
	line("12% increased damage with Shades", function(n) return shares("Damage", "INC", n) end)
	line("Your Shades are Spectral", shares("PhysicalDamageConvertToChaos", "BASE", 100))
	line("Decimating Strike", { mod(row("Life that Decimating Strike takes at once from an enemy with full Life", "% to 30%"), "BASE", 5) })      -- ("between 5% and 30% of Life", keyword help)
	-- Lethal Venom: one Poison at a time, and half of them come back for 16 seconds as Necrotic Poison, any number of which are on an enemy
	-- together (keyword help). Of n Poisons that last d seconds n/d end each second: n/d x 50% x 16 Necrotic ones are on it (tools/eng_patch.py)
	line("Cannot inflict non-Necrotic Poison on targets already inflicted with non-Necrotic Poison", { flag("OurOnePoison") })
	line("Non-Necrotic Poison you inflict has 50% chance to be re-inflicted as Necrotic Poison after expiring, with an unscalable duration of 16 seconds", function(n, s) return { mod("OurNecroticAgain", "BASE", n * s / 100) } end)
	-- Ritual Cadence: the Energy for one Trigger, and then 2 seconds in which none is gained (tools/eng_patch.py, in CalcTriggers.lua)
	line("Invocation Skills instead Trigger Spells every 2 seconds", function(n) return { mod("OurInvokesEvery", "BASE", n) } end)
	line("Invocation Skills cannot gain Energy while Triggering Spells", { flag("OurNoEnergyInvoking") })
	line("Invoked Spells consume 50% less Energy", function(n) return { mod("OurInvokedEnergy", "MORE", -n) } end)
	line("Increases and reductions to Magnitude of Bleeding also apply to Blood Ground damage over time", { flag("OurBleedOnGround") })
	for text, by in pairs({ ["Sand Disks have 20% increased Area of Effect"] = 1, ["Sand Disks have 20% reduced Area of Effect"] = -1 }) do line(text, function(n) return { mod("OurSandDiskArea", "INC", by * n) } end, true) end
	line("Damaging Spells consume a Power Charge if able to trigger Abyssal Apparition", { flag("OurApparition", when("OurApparitionCasts")) })
	line("Brinerot Arc Chains an additional time", { mod("ChainCountMax", "BASE", 1, { type = "SkillName", skillName = "Brinerot Arc" }) })
	-- (the four Skills to choose from come from this passive alone, so the one you have is the one you chose; its Spirit: rules.lua)
	line("Chosen Skill has 100% increased Runic Ward Cost Efficiency and no base Reservation", function(n)
		return { mod("WardCostEfficiency", "INC", n, { type = "SkillName", skillNameList = { "Leylines", "Remnants of Kalguur", "Conductive Runes", "Fragments of the Past" } }) } end)
	-- Traveller's Wisdom: how many of the +5 passives give the other thing is asked, and which attribute they gave
	line("Attribute Passive Skills can instead grant 5% increased Damage", function(n)
		local out = { mod("Damage", "INC", n, of("OurWisdomDamage")) }
		for _, a in ipairs({ "Str", "Dex", "Int" }) do out[#out + 1] = mod(a, "BASE", -5, of("OurWisdom" .. a)) end
		return out
	end)
	line("Attribute Passive Skills can instead grant 5% increased Armour, Evasion and Energy Shield", function(n)
		return { mod("Armour", "INC", n, of("OurWisdomDefences")), mod("Evasion", "INC", n, of("OurWisdomDefences")), mod("EnergyShield", "INC", n, of("OurWisdomDefences")) } end)
	line("Attribute Passive Skills can instead grant 5% increased Cost Efficiency", function(n) return { mod("CostEfficiency", "INC", n, of("OurWisdomCost")) } end)
	line("When you become Honourbound, gain a random non-damaging Shrine buff for 20 seconds", { flag("OurShrine", when("OurShrineAsked")) })
	line("Skills detonated by Detonators deal 20% more Damage", function(n) return { mod("Damage", "MORE", n, when("OurDetonated")) } end, true)
	line("Stags deal 20% more damage per leap", function(n) return { mod("Damage", "MORE", n, { type = "SkillName", skillName = "Vivid Stampede", includeTransfigured = true }, of("OurStagLeaps")) } end)
	line("Stags have 20% more Shock Magnitude per leap", function(n) return { mod("EnemyShockMagnitude", "MORE", n, { type = "SkillName", skillName = "Vivid Stampede", includeTransfigured = true }, of("OurStagLeaps")) } end)
	line("Conduit of the Stormy Seas creates two Conduits", { mod("DPS", "MORE", 100, { type = "SkillName", skillName = "Conduit of the Stormy Seas", includeTransfigured = true }, when("OurBothConduits")) })
	line("Culling Strike against Beasts while your Companion is in your Presence", { flag("CanCull", enemyIs("Beast"), when("OurCompanionNear")) })
	total("20% more Area of Effect of Ground Surfaces you create", "Bigger area of Ground Surfaces you make", "%")
	line("Warcries do not expend their Cooldown when used", { mod("CooldownRecovery", "OVERRIDE", 0.001, nil, 0, KeywordFlag.Warcry) })
	line("15% chance for Remnants you create to grant their effects twice", function(n) return { mod("RemnantEffect", "MORE", n) } end)
	line("50% chance for Projectiles to Pierce Enemies within 3m distance of you", function(n, far) return { mod("PierceChance", "BASE", n, nil, ModFlag.Projectile, 0, { type = "MultiplierThreshold", var = "enemyDistance", threshold = far * 10, upper = true }) } end)
	line("20% increased Elemental Ailment Application if you have Shapeshifted to an Animal form Recently", function(n)
		local t, out = { type = "Condition", var = "ShapeshiftToAnimal" }, {}
		for _, name in ipairs({ "EnemyIgniteChance", "EnemyShockChance", "EnemyFreezeBuildup", "EnemyChillMagnitude" }) do out[#out + 1] = mod(name, "INC", n, t) end
		return out
	end)
	line("Lightning Damage from Hits against enemies on Shocked Ground Contributes to Electrocution Buildup", { flag("LightningCanElectrocute", enemyIs("OurOnShockedGround")) })
	line("Lightning damage from Hits does not Contribute to Shock Chance", { flag("LightningCannotShock") })
	line("Targets you Electrocute are Shocked", { onEnemy(flag("Condition:Shocked", when("Electrocuted"))) })
	line("Enemies you Fully Armour Break are Maimed", { onEnemy(flag("Condition:Maimed", when("ArmourFullyBroken"))) })
	line("Enemies are Intimidated for 4 seconds when you Immobilise them", { onEnemy(flag("Condition:Intimidated", when("Immobilised"))) })
	line("30% increased effect of Intimidate inflicted by Boosted Skills", function(n)
		return { onEnemy(mod("DamageTaken", "INC", n / 10, when("Intimidated"))), onEnemy(mod("Damage", "INC", -n / 10, when("Intimidated"))) } end)
	line("1% Increased Blind Effect per Darkness spent in the last 8 seconds up to 30%", function(n, _, most) return { onEnemy(mod("BlindEffect", "INC", n, { type = "Multiplier", var = "OurDarknessSpent", limit = most, limitTotal = true, actor = "enemy" })) } end)
	line("Skills that consume Darkness count as consuming 8% increased amount of Darkness", function(n) return { mod("Multiplier:OurDarkness", "BASE", n / 100, { type = "Multiplier", var = "OurDarknessHeld", limitVar = "OurDarknessMax" }) } end)
	for _, t in ipairs({ "10% chance to Wither on Hit for 4 seconds per Necrotic Poison on targets", "50% chance to Wither on Hit for 4 seconds with Ambushing Dagger Skills" }) do line(t, { flag("Condition:CanWither") }) end
	line("Raise Shield inflicts Parried on Hit", { flag("CanParry") })
	for _, name in ipairs({ "InfusionMax", "FireInfusionMax", "ColdInfusionMax", "LightningInfusionMax" }) do counts(name) end      -- (the page has a row of them)
	counts("DazeMagnitude")      -- (Daze: "50% more" Heavy Stun buildup, CalcSetup.lua; tools/eng_patch.py makes that larger)
	-- added damage of the weapon you threw (tools/eng_patch.py, ourThrown)
	for _, t in ipairs({ "Cold", "Fire", "Lightning" }) do
		line("Gain added " .. t .. " Attack damage equal to 30% of thrown weapon's " .. t .. " damage", function(n) return { mod("OurThrown" .. t, "BASE", n, when("OurWeaponThrown")) } end)
	end
	-- Killstreak: what each milestone gives (keyword help). Its kills are asked; what only works on a kill, or for a moment, is left out
	line("Gain 1 Killstreak per Power of slain enemies", function()
		local function from(n) return { type = "MultiplierThreshold", var = "OurKillstreak", threshold = n } end
		return { mod("Evasion", "MORE", 15, from(25)), mod("EnergyShield", "MORE", 15, from(25)), mod("Damage", "INC", 30, from(150)), mod("Speed", "INC", 8, from(250)), mod("WarcrySpeed", "INC", 8, from(250)), mod("TotemPlacementSpeed", "INC", 8, from(250)),
			mod("MovementSpeed", "INC", 10, from(450)), mod("CritChance", "INC", 40, from(600)), flag("CanCull", from(1000), enemyIs("Unique")), mod("CullPercent", "INC", 100, from(1000), enemyIs("Unique")) }
	end)
	-- "60% increased Skill Speed, scaling down to 1% over 10 seconds, ... then back up", and the area the other way round: 30.5% of both on average
	line("Grants Sands of Time", function()
		local out = {}
		for _, k in ipairs({ { 30.5, 30.5, { type = "Condition", varList = { "OurSandsFast", "OurSandsWide" }, neg = true } }, { 60, 1, when("OurSandsFast") }, { 1, 60, when("OurSandsWide") } }) do
			for _, name in ipairs({ "Speed", "WarcrySpeed", "TotemPlacementSpeed" }) do out[#out + 1] = mod(name, "INC", k[1], k[3]) end
			out[#out + 1] = mod("AreaOfEffect", "INC", k[2], k[3])
		end
		return out
	end)
	line("Totems only use Skills when you fire an Attack Projectile", { mod("OurTotemsWait", "BASE", 1, of("OurShotsPerSecond")) })
	line("Dodging can expend up to 3 Owl Feathers, granting Primal Bounty 100% more Empowerment effect per additional Feather expended", function(_, n) return { mod("BuffEffect", "MORE", n, { type = "SkillName", skillName = "Primal Bounty", includeTransfigured = true }, of("OurMoreFeathers")) } end)

	----------------------------------------------------------------------------------------------------------------------- minions
	line("Minions gain 20% increased Movement Speed if they have dealt a Critical Hit Recently", function(n) return { mod("MinionModifier", "LIST", { mod = mod("MovementSpeed", "INC", n) }, when("OurMinionsCrit")) } end)
	line("Grant Elemental Archon to your Minions for 5 seconds when they Revive", function()      -- (what the Archon gives: CalcPerform.lua)
		local out, t = {}, when("OurMinionsRevived")
		for _, m in ipairs({ mod("ElementalDamage", "MORE", 25, nil, ModFlag.Spell), mod("EnemyFreezeBuildup", "MORE", 100, nil, ModFlag.Spell), mod("EnemyShockChance", "MORE", 100, nil, ModFlag.Spell), mod("EnemyIgniteChance", "MORE", 100, nil, ModFlag.Spell),
			mod("DealNoPhysical", "FLAG", true, nil, ModFlag.Spell), mod("DealNoChaos", "FLAG", true, nil, ModFlag.Spell) }) do out[#out + 1] = mod("MinionModifier", "LIST", { mod = m }, t) end
		return out
	end)
	line("Unique Tamed Beasts have 30% increased movement speed", function(n) return { mod("MinionModifier", "LIST", { mod = mod("MovementSpeed", "INC", n) }, skill("CreatesCompanion"), when("OurUniqueBeast")) } end)
	line("Summon 2 additional Infernal Hounds", function(n) return { mod("OurMoreHounds", "BASE", n) } end)      -- (counted together: tools/eng_patch.py, Calcs.lua)
	line("Unique Tamed Beasts are Possessed by random Azmeri Spirits, changing every 20 seconds", { flag("OurBeastSpirit", when("OurBeastSpiritAsked")) })
	-- (the game's text has a stray "n" in front)
	for _, stray in ipairs({ "", "n" }) do line(stray .. "Skills used by Overgrown Totems have: Fissures Branch an additional time Strikes deal Splash Damage Slams have 25% chance to cause an additional Aftershock", function(n)
		return { mod("DPS", "MORE", n, nil, 0, 0, skill("Slam"), skill("UsedByProxy"), when("OurTotemsOvergrown")) } end) end      -- (an Aftershock is the Slam's Hit again)

	----------------------------------------------------------------------------------------------------------------------- what you take
	-- "4 seconds after": the page's figures are for the Hit itself. Asked, and then the 30% are in them
	line("4 seconds after being Damaged by an Enemy Hit, take Damage equal to 30% of that Hit's Damage", function(_, n) return { mod("DamageTakenWhenHit", "MORE", n, when("OurPhasedLater")) } end)
	line("Defend with 200% of Armour against Critical Hits", function(n) return { mod("ArmourDefense", "MAX", n - 100, when("OurHitIsCrit")) } end)
	line("Prevent +15% of Damage from Deflected Critical Hits", function(n) return { mod("DeflectEffect", "BASE", n, when("OurHitIsCrit")) } end)
	line("Defend with 120% of Armour against Projectile Attacks", function(n) return { mod("ArmourDefense", "MAX", n - 100, when("OurHitIsProjectile")) } end)
	line("Deflect Hits you take if you haven't Deflected Recently", { flag("OurDeflectAll", when("OurNoDeflect")) })
	line("20% of Damage taken from Deflected Hits Recouped as Life", function(n) return { mod("OurRecoupDeflected", "BASE", n) } end, true)
	line("Deflected Hits cannot inflict Bleeding on you", { flag("OurDeflectStopsBleed") })
	line("5% of Physical Damage prevented Recouped as Energy Shield per monster Power", function(n) return { mod("OurPreventedRecoup", "BASE", n), flag("OurAsksPower", of("OurMonsterPower")) } end)
	line("Take 50% less Damage over Time if you've started taking Damage over Time in the past second", function(n) return { mod("DamageTakenOverTime", "MORE", -n, when("OurDotJustBegan")) } end)
	line("Take 50% more Damage over Time if you haven't started taking Damage over Time in the past second", function(n) return { mod("DamageTakenOverTime", "MORE", n, when("OurDotJustBegan", true)) } end)
	line("Hit damage is taken from Mana before Life if your current Mana is higher than your current Life", { flag("OurManaFirst") })
	line("20% of Damage from Hits is taken from your nearest Shade's Life before you", function(n) return { mod("takenFromRadianceSentinelBeforeYou", "BASE", n, { type = "MultiplierThreshold", var = "OurShadeLife", threshold = 1 }), mod("TotalRadianceSentinelLife", "BASE", 1, of("OurShadeLife")), flag("OurShadeAsked", when("OurShadeNear")) } end, true)
	line("25% increased Chance to Block if you've Blocked a Hit with a Blocking Skill Recently", function(n) return { mod("BlockChance", "INC", n, when("BlockedRecently")) } end)
	line("You cannot be Light Stunned if you've been Stunned Recently", { flag("StunImmune", when("StunnedRecently")) })
	line("You are Unaffected by Chill while Dodge Rolling", { mod("SelfChillEffect", "MORE", -100, when("InDodgeRoll")) })
	line("5% increased Movement Speed Penalty from using Skills while moving", function(n) return { mod("MovementSpeedPenalty", "INC", n) } end)
	names["movement speed penalty from using skills while moving"], names["movement speed penalty from using skills"] = "MovementSpeedPenalty", "MovementSpeedPenalty"
	line("Movement Speed bonus from Sprinting is halved", { mod("MovementSpeed", "INC", -25, when("Sprinting")) })      -- (the bonus is 50%)
	-- (the engine gave the Minions this buff after it had handed them your modifiers, so it never reached one: ourEarly below, 27 Dec 2026)
	special["^(%d+)%% chance to gain archon of undeath .+$"] = { flag("OurArchonOfUndeath", when("AffectedByArchon")) } counts("OurArchonOfUndeath")
	-- (the calculator's own set a name for these that its Blind never asks for, and looked for your Totem on the enemy: 27 Dec 2026)
	for text, tag in pairs({ ["Cannot be Blinded"] = false, ["Cannot be Blinded while on Full Life"] = when("FullLife") }) do
		line(text, { flag("CannotBeBlinded", tag or nil), flag("Condition:CannotBeBlinded", tag or nil), flag("BlindImmune", tag or nil) })
	end
	-- (read as Stun Threshold of Attacks, which the sum for yours never asks for)
	line("100% increased Stun Threshold during Empowered Attacks", function(n) return { mod("StunThreshold", "INC", n, when("Empowered")) } end)
	line("Hits against you have 50% reduced Critical Damage Bonus while you have a Totem", function(n) return { onEnemy(mod("CritMultiplier", "INC", -n, nil, ModFlag.Hit, enemyIs("HaveTotem"))) } end)
	-- (the area is summed up before the Detonation Time is known: ourSkillStart below)
	line("Fragment Skills have 10% increased Area of Effect per second of Detonation Time", function(n) return { mod("OurAreaPerDetonation", "BASE", n, skill("Fragment")) } end) counts("OurAreaPerDetonation")
	-- (read, but by sums that use them for nothing a player sees: said in a row as well, 27 Dec 2026)
	line("Invocated skills have 30% increased Maximum Energy", function(n) return { mod("MaximumEnergy", "INC", n, skill("Invocation")), mod(row("More Energy your Invocations can hold", "%"), "BASE", n) } end)
	line("10% reduced Trap Detonation Time", function(n) return { mod("DetonationTime", "INC", -n, nil, 0, KeywordFlag.Trap), mod(row("Time before your Traps go off", "%", 100), "BASE", -n) } end)
	line("+0.5 metres to Dodge Roll distance while Surrounded", function(n) return { mod("DodgeRollDistance", "BASE", n, when("Surrounded")), mod(row("Length of your Dodge Roll", " metres", 4.6), "BASE", n, when("Surrounded")) } end)
	named("EnemyKnockbackDistance", "INC", "Distance you Knock enemies Back", "%", 100)
	line("Area Skills have 20% chance to Knock Enemies Back on Hit", function(n) return { mod("EnemyKnockbackChance", "BASE", n, skill("Area")), mod(row("Chance to Knock enemies Back", "%"), "BASE", n, skill("Area")) } end)
	line("Knocks Back Enemies if you get a Critical Hit with a Quarterstaff", { mod(row("Chance that a Critical Hit Knocks enemies Back", "%"), "BASE", 100, nil, ModFlag.Quarterstaff) })
	-- (a Command's Mana is paid by you, by a Skill of its own: the engine looked for the mark of the Minion's Skill on it)
	line("15% increased Mana Cost Efficiency of Command Skills", function(n) return { mod("ManaCostEfficiency", "INC", n, skill("CommandsMinions")), mod(row("Mana Cost Efficiency of your Commands", "%"), "BASE", n) } end)
	line("30% reduced Mana Cost Efficiency of Command Skills", function(n) return { mod("ManaCostEfficiency", "INC", -n, skill("CommandsMinions")), mod(row("Mana Cost Efficiency of your Commands", "%"), "BASE", -n) } end)      -- (a Sceptre; it was read and changed nothing, 28 Dec 2026)
	total("Totems have 12% additional Physical Damage Reduction", "Physical Damage your Totems do not take", "%")
	line("Blind you inflict with Hits against Enemies is also applied to You", { flag("Blind", enemyIs("Blinded")), flag("Condition:Blinded", enemyIs("Blinded")) })
	line("-1 second to Energy Shield Recharge Delay when you enter Stealth", function(n) return { mod("EnergyShieldRechargeFaster", "BASE", -n, when("OurEnteredStealth")) } end)
	line("-0.2 seconds to current Energy Shield Recharge delay per Combo expended when using Skills", function(n) return { mod("EnergyShieldRechargeFaster", "BASE", -n, { type = "Multiplier", var = "OurComboSpent", limit = math.floor(4 / n) }) } end)
	line("Bear Spirit gains Embrace of the Wild", { mod("LifeRegenPercent", "BASE", 2, when("OurBearNear")), mod("DamageTaken", "MORE", -8, when("OurBearNear")) })
	line("Your Totems apply Ravenous on Hit for 8 seconds", { flag("OurRavenousLeech", when("OurRavenous")) })      -- (tools/eng_patch.py, CalcOffence.lua)
	line("Gain Guard for 4 seconds equal to 25% of Damage Blocked", function(_, n) return { mod("OurGuardFromBlock", "BASE", n, when("OurGuardUp")) } end, true)
	-- Embrace the Night: a pool of its own in front of Life and Energy Shield
	line("Base Maximum Nightguard is 100", function(n) return { flag("PlayerHasNightguard"), mod("Nightguard", "BASE", n) } end)
	line("+10 to Maximum Nightguard per Level", function(n) return { mod("Nightguard", "BASE", n, { type = "Multiplier", var = "Level" }) } end)
	line("If you would lose Energy Shield or Life from taking Damage, Reserve that much Nightguard instead if able", { flag("OurNightguardUsed") })
	line("Nightguard Reservation lasts for 5 seconds", function(n) return { mod("OurNightguardLasts", "BASE", n) } end) lasts("OurNightguardLasts", "Nightguard that took damage comes back after", 0)
	line("Regenerate 1 Rage per second per 4 Rage spent Recently", function(n, per) return { mod("RageRegen", "BASE", n, { type = "Multiplier", var = "OurRageSpent", div = per }) } end)
	line("Ignites you cause are reflected back to you", { flag("OurIgnitesReflected") })
	line("Mana Flasks gain 0.5 charges per Second while they have less than 10 charges", function(n, most) return { mod("OurManaFlaskSlowGain", "BASE", n) } end)

	----------------------------------------------------------------------------------------------------------------------- Undying Hate, Heroic Tragedy
	-- (the passives they turn others into; the calculator reads the other lines of them)
	line("Gain no inherent bonus from Dexterity", { flag("NoDexBonusToAccuracy") })
	do
		local function tribute(per) return { type = "PerStat", stat = "Tribute", div = per } end
		line("Recover 1% of maximum Life on Kill per 50 Tribute", function(n, per) return { mod("LifeOnKill", "BASE", 1, { type = "PercentStat", stat = "Life", percent = n }, tribute(per)) } end)
		line("Recover 1% of maximum Mana on Kill per 50 Tribute", function(n, per) return { mod("ManaOnKill", "BASE", 1, { type = "PercentStat", stat = "Mana", percent = n }, tribute(per)) } end)
		line("Minions lose 2% Life per 10 Tribute you have when following Commands", function(n, per) return { mod(row("Life a Minion loses when it follows a Command", "%"), "BASE", n, tribute(per)) } end)
		line("Projectiles have 10% chance for an additional Projectile when Forking per 10 Tribute", function(n, per) return { mod(row("Chance of one more Projectile on a Fork", "%"), "BASE", n, tribute(per)) } end)
		line("1% chance when you gain a Charge to gain an additional Charge per 10 Tribute", function(n, per)
			local out = {}
			for _, c in ipairs({ "Power", "Frenzy", "Endurance" }) do out[#out + 1] = mod(row("Chance of one more " .. c .. " Charge", "%"), "BASE", n, tribute(per)) end
			return out
		end)
		line("Remnants you create have 2% increased effect per 10 Tribute", function(n, per) return { mod("RemnantEffect", "INC", n, tribute(per)) } end)
		line("Inherent loss of Rage is 2% slower per 10 Tribute", function(n, per) return { mod("InherentRageLoss", "INC", -n, tribute(per)) } end)
		line("Gain Deflection Rating equal to 2% of Evasion Rating per 25 Tribute", function(n, per) return { mod("EvasionGainAsDeflection", "BASE", n, tribute(per)) } end)
		line("Charms applied to you have 1% increased Effect per 10 Tribute", function(n, per) return { mod("CharmEffect", "INC", n, { type = "ActorCondition", actor = "player" }, tribute(per)) } end)
		line("Your Heavy Stun buildup empties 1% faster per 10 Tribute", function(n, per) return { mod(row("Your Heavy Stun buildup empties faster", "%"), "BASE", n, tribute(per)) } end)
	end
	line("You deal 1% more Damage per 2 total Power of your Undead Minions", function(n, per) return { mod("Damage", "MORE", n, { type = "Multiplier", var = "OurUndeadPower", div = per }) } end)
	-- ("Recovery which Overflows its maximum can be recovered up to 1.5 times that maximum", keyword help)
	line("Mana Recovery from Regeneration Overflows maximum Mana", { mod(row("Mana that Regeneration can take you to", ""), "BASE", 1, { type = "PercentStat", stat = "Mana", percent = 150 }) })
	-- (one of four, each as likely as the others; a Projectile that cannot collide with a target does not hit it)
	line("Projectiles do one of the following at random: Fork an additional time Chain an additional time Chain from Terrain an additional time Cannot collide with targets", {
		mod("ForkChance", "BASE", 25, nil, ModFlag.Projectile), mod("ChainChance", "BASE", 25, nil, ModFlag.Projectile), mod("TerrainChainChance", "BASE", 25, nil, ModFlag.Projectile), mod("DPS", "MORE", -25, nil, ModFlag.Projectile) })
	-- Which Notable the jewel turns another into goes by its number (timeless.lua, 2 Jan 2027). A guide that only names the jewel gives no number: then it is asked.
	-- ourTurned: the Notables around the jewel that are taken, in order: { id, name, kind }
	ourTurned = {}
	local function turn(env, modDB)
		ourTurned = {}
		local ids, into = {}, {}
		for id, n in pairs(env.allocNodes or {}) do if n.type == "Notable" and n.conqueredBy and not ourJewelNumber(env.spec, n.conqueredBy, n.conqueredSocket) then ids[#ids + 1] = id end end
		if #ids == 0 then return end
		table.sort(ids)
		for i, id in ipairs(ids) do
			ourTurned[i] = { id = id, name = env.allocNodes[id].dn, kind = env.allocNodes[id].conqueredBy.conqueror.type }
			modDB:NewMod("OurTurnedAsked", "FLAG", true, "Timeless Jewel", { type = "Condition", var = "OurTurned" .. i })
		end
		for _, v in ipairs(modDB:List(nil, "OurTurnedInto")) do
			local t = ourTurned[v.n]
			for _, x in ipairs(t and env.spec.tree.legion.nodes or {}) do if x.id == v.id and x.id:find("^" .. t.kind) then into["Tree:" .. t.id], t.into = x, x.dn end end
		end
		if not next(into) then return end
		local db = modDB
		while db do      -- (what the Notable gave before goes)
			for _, list in pairs(db.mods) do for i = #list, 1, -1 do if into[list[i].source] then table.remove(list, i) end end end
			db = db.parent
		end
		for source, x in pairs(into) do for _, m in ipairs(x.modList or {}) do modDB:AddMod(modLib.setSource(copyTable(m), source)) end end
	end

	----------------------------------------------------------------------------------------------------------------------- the maths
	-- (called from tools/eng_patch.py's lines in CalcPerform.lua and CalcDefence.lua, where what they need is known)
	local function shadeLife(s)
		local base, inc, more = 0, s.skillModList and s.skillModList:Sum("INC", s.skillCfg, "ShadeLife") or 0, 1
		for _, e in ipairs(s.effectList or { s.activeEffect }) do
			local ge = e.grantedEffect
			for _, set in ipairs(ge and ge.statSets or {}) do
				local has = calcLib.ourHasStat(ge, set, "skill_shade_base_maximum_life") or calcLib.ourHasStat(ge, set, "support_shade_maximum_life_+%_final")
				local ok, stats
				if has then ok, stats = pcall(calcLib.buildSkillInstanceStats, e, ge, set) end
				if ok and (stats["skill_shade_base_maximum_life"] or stats["support_shade_maximum_life_+%_final"]) then
					base = math.max(base, stats["skill_shade_base_maximum_life"] or 0)
					inc = inc + (stats["shade_maximum_life_+%"] or 0)      -- (quality)
					more = more * (1 + (stats["support_shade_maximum_life_+%_final"] or 0) / 100)
					break
				end
			end
		end
		return math.floor(base * (1 + inc / 100) * more + 0.5)
	end
	-- before the flasks
	function ourEarly(env, modDB, enemyDB)
		turn(env, modDB)
		-- (the calculator adds up Tribute after the attributes and Charms that go by it, and leaves out "20% increased Tribute")
		local more = modDB:Sum("INC", nil, "Tribute")
		if more ~= 0 then modDB:NewMod("Tribute", "BASE", math.floor(modDB:Sum("BASE", nil, "Tribute") * more / 100), "Disciple of Darkness") end
		if env.player.output then env.player.output.Tribute = modDB:Sum("BASE", nil, "Tribute") end
		if modDB:Flag(nil, "OurArchonOfUndeath") then
			local scale = (1 + modDB:Sum("INC", nil, "ArchonEffect", "BuffEffectOnSelf") / 100) * modDB:More(nil, "ArchonEffect")
			modDB:NewMod("MinionModifier", "LIST", { mod = mod("Damage", "MORE", 25 * scale) }, "Archon of Undeath", skill("CreatesUndeadMinion"))
		end
		-- the Life of a Shade: "Shades have 1,022 maximum Life", by the level of the Skill that makes it. Several such Skills: the most
		local life = 0
		for _, s in ipairs(env.player.activeSkillList or {}) do life = math.max(life, shadeLife(s)) end
		if life > 0 then
			modDB:NewMod(ourTotalRow("Life of a Shade", ""), "BASE", life, "Shades")
			if modDB:Flag(nil, "Condition:OurShadeNear") and modDB:Sum("BASE", nil, "Multiplier:OurShadeLife") == 0 then modDB:NewMod("Multiplier:OurShadeLife", "BASE", life, "Shades") end
		end
		for id, itemId in pairs(env.spec and env.spec.jewels or {}) do
			local base = env.spec.allocNodes[id] and env.build.itemsTab.items[itemId] and tostring(env.build.itemsTab.items[itemId].baseName) or ""
			for _, kind in ipairs({ "Ruby", "Emerald", "Sapphire" }) do if base:find(kind .. "$") then modDB:NewMod("Condition:OurTree" .. kind, "FLAG", true, "Jewels") end end
		end
		-- the Apparition casts the same Spell for less damage, by the level its Skill has at yours
		if modDB:Flag(nil, "OurApparition") then
			local skillData, less = data.skills.TriggeredAbyssalApparitionPlayer, nil
			for i = 1, 20 do if skillData.levels[i] and skillData.levels[i].levelRequirement <= (env.build.characterLevel or 1) then less = skillData.statSets[1].levels[i][1] end end
			if less then modDB:NewMod("DPS", "MORE", 100 + less, "Abyssal Apparition", ModFlag.Spell, 0, { type = "SkillType", skillTypeList = { SkillType.Channel, SkillType.Cooldown, SkillType.Triggered }, neg = true }) end
		end
		-- (not on the line itself: the calculator looks only whether such a mod is there, not whether its condition holds)
		if modDB:Flag(nil, "OurTreeExposure") then for _, t in ipairs({ "Fire", "Cold", "Lightning" }) do modDB:NewMod(t .. "ExposureChance", "BASE", 100, "Jewels") end end
		local daze = modDB:Sum("INC", nil, "DazeMagnitude")      -- (Daze: 50% more Heavy Stun buildup, CalcSetup.lua)
		if daze ~= 0 then enemyDB:NewMod("HeavyStunBuildup", "MORE", (150 + daze / 2) / 1.5 - 100, "Magnitude of Daze", { type = "Condition", var = "Dazed" }) end
		local w = env.player.weaponData1
		for _, t in ipairs({ "Cold", "Fire", "Lightning" }) do
			local share = modDB:Sum("BASE", nil, "OurThrown" .. t) / 100
			for _, k in ipairs(share > 0 and w and { "Min", "Max" } or {}) do modDB:NewMod(t .. k, "BASE", math.floor((w[t .. k] or 0) * share), "Thrown weapon", ModFlag.Attack) end
		end
	end
	-- at the start of a skill's own sums (CalcOffence.lua): what is said of Sand Disks and of Blood Ground
	function ourSkillStart(activeSkill, skillModList)
		local e, cfg = activeSkill.activeEffect, activeSkill.skillCfg
		local wide = skillModList:Sum("BASE", cfg, "OurAreaPerDetonation")
		if wide ~= 0 then
			local seconds = skillModList:Sum("BASE", cfg, "DetonationTime") * calcLib.mod(skillModList, cfg, "DetonationTime")
			if seconds > 0 then skillModList:NewMod("AreaOfEffect", "INC", wide * seconds, "Detonation Time") end
		end
		local set = e.statSetCalcs and e.statSetCalcs.statSet or e.statSet and e.statSet.statSet
		local label = set and set.label
		if label and label:find("^Sand Disks?$") or label == "Sand of the Dunes" then
			local area = skillModList:Sum("INC", nil, "OurSandDiskArea")
			if area ~= 0 then skillModList:NewMod("AreaOfEffect", "INC", area, "Sand Disks") end
		elseif label == "Blood Ground" and skillModList:Flag(nil, "OurBleedOnGround") then
			local inc = skillModList:Sum("INC", { flags = 0, keywordFlags = KeywordFlag.Bleed }, "AilmentMagnitude") - skillModList:Sum("INC", nil, "AilmentMagnitude")
			if inc ~= 0 then skillModList:NewMod("Damage", "INC", inc, "Coagulation", ModFlag.Dot) end
		end
	end
	-- the chance to Deflect is known: how much of the damage you take on average comes from Deflected Hits
	function ourAfterDeflect(env, modDB, output)
		local chance, rest = (output.DeflectChance or 0) / 100, 1 - (output.DeflectEffect or 0) / 100
		local recoup = modDB:Sum("BASE", nil, "OurRecoupDeflected")
		if recoup > 0 and chance > 0 then modDB:NewMod("LifeRecoup", "BASE", recoup * chance * rest / (chance * rest + 1 - chance), "Mending Deflection") end
		if modDB:Flag(nil, "OurDeflectStopsBleed") then modDB:NewMod("AvoidBleed", "BASE", output.DeflectChance or 0, "Staunch Deflection") end
		local prevented = modDB:Sum("BASE", nil, "OurPreventedRecoup")
		if prevented > 0 then
			local power = modDB:Sum("BASE", nil, "Multiplier:OurMonsterPower")
			if power == 0 then power = env.enemyDB:Flag(nil, "Condition:Unique") and 20 or 1 end
			modDB:NewMod("PhysicalDamageMitigatedEnergyShieldPseudoRecoup", "BASE", prevented * power / calcLib.mod(modDB, nil, "EnergyShieldRegen"), "Scarred Faith")      -- (Regeneration has no part in it)
			modDB:NewMod("PhysicalDamageMitigatedEnergyShieldPseudoRecoupDuration", "BASE", 8, "Scarred Faith")
		end
		-- (Recoup is a share of the damage you take: of 100 Chaos Damage you stop as many as your resistance says, and take the rest)
		local chaos, resist = modDB:Sum("BASE", nil, "OurChaosPrevented"), output.ChaosResist or 0
		if chaos > 0 and resist > 0 and resist < 100 then for _, r in ipairs({ "Life", "Mana" }) do modDB:NewMod("Chaos" .. r .. "Recoup", "BASE", chaos * resist / (100 - resist), "Chaos Damage prevented") end end
	end
	-- the pools are known: Harmony Within, Nightguard, and Guard from what you Block
	function ourPools(env, modDB, output)
		if modDB:Flag(nil, "OurManaFirst") and (output.ManaUnreserved or 0) > (output.LifeUnreserved or 0) then modDB:NewMod("DamageTakenFromManaBeforeLife", "BASE", 100, "Harmony Within") end
		if modDB:Flag(nil, "OurNightguardUsed") then modDB:NewMod("AegisValue", "MAX", output.UnreservedNightguard or 0, "Embrace the Night") end
		local block = modDB:Sum("BASE", nil, "OurGuardFromBlock")
		if block > 0 and (output.totalEnemyDamage or 0) > 0 then
			modDB:NewMod("GuardAbsorbRate", "BASE", 100, "Righteous Bastion")
			modDB:NewMod("GuardAbsorbLimit", "MAX", output.totalEnemyDamage * block / 100, "Righteous Bastion")
		end
		if env.ourWardGuard and (output.Ward or 0) > 0 then      -- (Olroth's Resolve: flasks.lua)
			modDB:NewMod("GuardAbsorbRate", "BASE", 100, "Olroth's Resolve")
			modDB:NewMod("GuardAbsorbLimit", "MAX", output.Ward * env.ourWardGuard, "Olroth's Resolve")
		end
	end
	return
end

----------------------------------------------------------------------------------------------------------------------------- settings
local check, count, have = L.check, L.count, L.have
local function offer(o, name) o.ourOffer = name return not have[o.var] and o or nil end
local list = {}
local function add(o) if o then list[#list + 1] = o end end
local function yes(name, label, tip, enemy) add(offer(check("conditionOur" .. name:gsub("^Our", ""), label, name, tip, enemy), name)) end
local function many(name, label, tip) add(offer(count("multiplierOur" .. name:gsub("^Our", ""), label, name, tip), name)) end
yes("OurFromReady", "Do you use the Skill from Ready Stance?", "Hold a Sword Skill down to enter it. An Echo of it deals half the damage.")
yes("OurRedbladeForged", "Does the Strike consume Redblade-Forged?", "A Forged Mirage then Echoes it for half the damage.")
yes("OurDetonated", "Is the Skill detonated by a Detonator?", "A Detonator Skill makes gas, Oil, grenades, Fragments, Bolts and the like explode when it touches them. This Skill is then what explodes.")
yes("OurBothConduits", "Do both Conduits hit the enemy?", "Conduit of the Stormy Seas makes two. Off: one of them counts.")
yes("OurCompanionNear", "Is your Companion in your Presence?")
yes("OurWeaponThrown", "Have you thrown your weapon?", "Skills that throw it leave it lying there; you get part of its Elemental damage while it does.")
yes("OurMinionsCrit", "Have your Minions dealt a Critical Hit Recently?")
yes("OurMinionsRevived", "Has your Minion Revived in the past 5 seconds?", "It has Elemental Archon then: 25% more Elemental Damage with Spells, and its Spells deal no other damage.")
yes("OurTotemsOvergrown", "Are your Melee Totems Overgrown?", "Their Slams then have a 25% chance of one more Aftershock. The Skill that places the Totem does not make it so itself.")
yes("OurUniqueBeast", "Is your tamed Beast a Unique one?")
yes("OurPhasedLater", "Count the damage that Phased Form gives you 4 seconds later?", "You take 30% less from a Hit, and 30% of it 4 seconds after. Off: the figures are for the Hit alone.")
yes("OurHitIsCrit", "Is the Hit on you a Critical Hit?", "Only for lines that say \"against Critical Hits\". The figures then are for such a Hit.")
yes("OurHitIsProjectile", "Is the Hit on you a Projectile Attack?", "Only for a line that says \"against Projectile Attacks\". The figures then are for such a Hit.")
yes("OurDotJustBegan", "Did the damage over time on you begin in the past second?", "Heartstopper: 50% less damage in that second, and 50% more after it. Off: it has been on you for longer.")
yes("OurParriedRecently", "Have you Parried Recently?")
yes("OurEnteredStealth", "Did you enter Stealth while your Energy Shield waited to Recharge?")
yes("OurBearNear", "Is your Bear Spirit near you?", "You regenerate 2% of maximum Life each second, and it takes 8% of the damage you would take, as long as it lives.")
yes("OurRavenous", "Is the enemy Ravenous?", "Your Totems make it so with a Hit, for 8 seconds. Hits on it Leech twice the Life.")
yes("OurApparitionCasts", "Do you have a Power Charge for each Spell you cast?", "Each takes one, and the Abyssal Apparition casts the same Spell for part of its damage. It does not work with Spells you channel, that have a cooldown, or that something else sets off.")
yes("OurOnShockedGround", "Is the enemy on Shocked Ground?", nil, true)
many("OurShadesEcho", "# of Shades that Echo your Ambushing Attack:", "Each Echoes a melee Attack for half the damage. It counts while your Attack is Ambushing. You can have 3 Shades, and more with some passives. Left empty, none is counted.")
many("OurStagLeaps", "# of leaps the Stags have made:", "Each makes their damage 20% more. Left empty, none is counted.")
many("OurKillstreak", "Your Killstreak:", "What it gives you from 25, 150, 250, 450, 600 and 1000 on is counted. Left empty, none is.")
many("OurShotsPerSecond", "# of Attack Projectiles you fire each second:", "Your Totems use their Skill only when you do. Left empty, they are not held back.")
many("OurMoreFeathers", "# of Owl Feathers beyond the first you spend on a Dodge:", "Each makes Primal Bounty 100% stronger. Left empty, only the first is counted.")
yes("OurShadeNear", "Do you have a Shade out?", "Part of the damage of Hits is taken from its Life first. How much Life it has comes from the level of the Skill that makes it.")
many("OurShadeLife", "Life of your nearest Shade:", "Part of the damage of Hits is taken from it first. Fill this in when a Hit has taken some of it already. Left empty, a Shade with all its Life is counted when you say above that you have one.")
many("OurUndeadPower", "Power of all your Undead Minions together:", "1 for a normal one, 2 for a magic, 5 for a rare and 20 for a unique one, and some kinds count for more or less. Left empty, none is counted.")
-- what the Notables around Undying Hate or Heroic Tragedy have become: a setting for each one taken, by its name (ourTurned, above)
do
	local lists = { abyss = { { val = "NONE", label = "Not chosen" } }, kalguur = { { val = "NONE", label = "Not chosen" } } }
	for _, x in ipairs(LoadModule("Data/TimelessJewelData/LegionPassives").nodes or {}) do
		local kind = tostring(x.id):match("^(%a+)_notable")
		if lists[kind] then table.insert(lists[kind], { val = x.id, label = x.dn }) end
	end
	local both = {}
	for _, kind in ipairs({ "abyss", "kalguur" }) do table.sort(lists[kind], function(a, b) if a.val == "NONE" or b.val == "NONE" then return a.val == "NONE" and b.val ~= "NONE" end return a.label < b.label end) for i, x in ipairs(lists[kind]) do if i > 1 or #both == 0 then both[#both + 1] = x end end end
	for i = 1, 17 do if not have["ourTurned" .. i] then      -- (17: the most any socket has in the jewel's ring)
		add(setmetatable({ var = "ourTurned" .. i, type = "list", ifCond = "OurTurned" .. i,
			tooltip = "The jewel turns every Notable around it into another, and its number decides which. The game shows it on the passive tree. Not chosen: it counts as it was.",
			apply = function(val, modList) if val and val ~= "NONE" then modList:NewMod("OurTurnedInto", "LIST", { n = i, id = val }, "Config") end end },
			{ __index = function(_, key)
				local t = ourTurned and ourTurned[i]
				if key == "label" then return t and "What has " .. t.name .. " become?" or "What has Notable " .. i .. " around the jewel become?" end
				if key == "list" then return t and lists[t.kind] or both end
			end }))
	end end
end
many("OurComboSpent", "Combo you spent while your Energy Shield waited to Recharge:", "Each takes 0.2 seconds off the wait. Left empty, none is counted.")
many("OurRageSpent", "Rage you spent Recently:", "Left empty, none is counted.")
many("OurShadowcloak", "Your Shadowcloak:", "Each stack takes 1 Physical Damage off a Hit, before your Armour. The stacks are used up by it. Left empty, none is counted.")
many("OurMonsterPower", "Power of the enemy that Hits you:", "1 for a normal monster, 2 for a magic, 5 for a rare and 20 for a unique one. Left empty: 20 for a boss, 1 without one.")
if not have.ourSandsOfTime then
	list[#list + 1] = { var = "ourSandsOfTime", type = "list", label = "Sands of Time:", ifCond = "OurSandsFast", ourOffer = "OurSandsFast",
		tooltip = "It moves between 60% and 1% increased Skill Speed and back, 10 seconds each way, and the other way round for Area of Effect. The average of both is 30.5%.",
		list = { { val = "AVERAGE", label = "Average" }, { val = "FAST", label = "At its fastest" }, { val = "WIDE", label = "At its widest" } },
		apply = function(val, modList)
			if val == "FAST" or val == "WIDE" then modList:NewMod("Condition:OurSands" .. (val == "FAST" and "Fast" or "Wide"), "FLAG", true, "Config") end
		end }
end
for _, k in ipairs({ { "Damage", "5% increased Damage" }, { "Defences", "5% increased Armour, Evasion and Energy Shield" }, { "Cost", "5% increased Cost Efficiency" } }) do
	many("OurWisdom" .. k[1], "# of your +5 attribute passives that give " .. k[2] .. ":", "Traveller's Wisdom. Say below which attribute they show in the tree, so that their +5 is taken away again. Left empty, none is counted.")
end
if not have.ourWisdomFrom then
	list[#list + 1] = { var = "ourWisdomFrom", type = "list", label = "The attribute those passives show in the tree:", ifCond = "OurWisdomAsked", ourOffer = "OurWisdomDamage",
		tooltip = "The tree still gives +5 of it for each of them. Choose it here and that is taken away.",
		list = { { val = "NONE", label = "Not chosen" }, { val = "Str", label = "Strength" }, { val = "Dex", label = "Dexterity" }, { val = "Int", label = "Intelligence" } },
		apply = function(val, modList) if val and val ~= "NONE" then for _, k in ipairs({ "Damage", "Defences", "Cost" }) do
			modList:NewMod("Multiplier:OurWisdom" .. val, "BASE", 1, "Config", { type = "Multiplier", var = "OurWisdom" .. k }) end end end }
end
-- the Shrines whose buff can be had this way and moves a number (45-second Shrines of the maps, the same buffs)
local shrines = {
	{ "Acceleration", "40% increased Movement Speed", "60% increased Skill Speed" },
	{ "Diamond" },
	{ "Enduring", "50% increased maximum Life", "100% increased Global Armour, Evasion and Energy Shield" },
	{ "Replenishing", "Regenerate 10% of maximum Mana per second", "Regenerate 10% of maximum Life per second" },
	{ "Resistance", "+50% to all Elemental Resistances", "+10% to all maximum Resistances" },
}
if not have.ourShrine then
	local choices = { { val = "NONE", label = "None" } }
	for _, s in ipairs(shrines) do choices[#choices + 1] = { val = s[1], label = s[1] .. " Shrine" } end
	list[#list + 1] = { var = "ourShrine", type = "list", label = "Which Shrine's buff do you have?", ifCond = "OurShrineAsked", ourOffer = "OurShrineAsked", list = choices,
		tooltip = "You get a random one for 20 seconds when you become Honourbound. Shrines that only change what drops, and the one that makes you immune to damage, are not in the list.",
		apply = function(val, modList)
			for _, s in ipairs(shrines) do if s[1] == val then
				for i = 2, #s do
					local mods, extra = modLib.parseMod(s[i])
					if not mods or extra then error("OurPassives: not read: " .. s[i], 0) end
					for _, m in ipairs(copyTable(mods)) do modList:AddMod(modLib.setSource(m, s[1] .. " Shrine")) end
				end
				if val == "Diamond" then modList:NewMod("CritChance", "OVERRIDE", 100, "Diamond Shrine") end
			end end
		end }
end
-- The Natural Order: the Spirit your Unique Beast has now. What each gives is in items.lua ("Which Spirit possesses you")
if have.ourSpirit and not have.ourBeastSpirit then
	local mine = have.ourSpirit
	list[#list + 1] = { var = "ourBeastSpirit", type = "list", label = "Which Spirit possesses your Beast?", ifCond = "OurBeastSpiritAsked", ourOffer = "OurBeastSpiritAsked", list = mine.list,
		tooltip = "Only a tamed Unique Beast has one, and it is another every 20 seconds.",
		apply = function(val, modList, enemyModList)
			if not val or val == "NONE" then return end
			local own = new("ModList") mine.apply(val, own, new("ModList"))
			for _, m in ipairs(own) do if not m.name:find("^Condition:OurSpirit") then modList:NewMod("MinionModifier", "LIST", { mod = m }, "Azmeri Spirit", { type = "SkillType", skillType = SkillType.CreatesCompanion }) end end
		end }
end
return list
