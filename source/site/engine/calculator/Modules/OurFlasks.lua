-- What flasks, charms, and the lines about them do (27 Dec 2026). tools/eng_patch.py copies this file to Modules/OurFlasks.lua. Loaded twice,
-- as items.lua is: at the end of rules.lua (the lines, and ourBottleWords: the words of each flask's and charm's row on the page) and at the end of
-- config.lua ("Is ... up?": what a flask or charm gives while it lasts counts when it is ticked).
local part, L = ...

if part == "rules" then
	local mod, flag, special, line = L.mod, L.flag, L.special, L.O.line
	local function when(var, neg) return { type = "Condition", var = var, neg = neg } end
	-- own: said by the flask or charm itself. all: said by something else, of every flask or charm
	local function told(name, text, k, extra)
		line(text, function(...)
			local v, out = { ... }, {}
			out[1] = mod(name, "LIST", { k = k, n = v[1] or 1, m = v[2], keyOfScaledMod = "n" })
			for _, m in ipairs(extra and extra(...) or {}) do out[#out + 1] = m end
			return out
		end)
	end
	local function own(text, k, extra) told("OurBottleOwn", text, k, extra) end
	local function all(text, k, extra) told("OurBottle", text, k, extra) end
	local function rage() return { flag("Condition:CanGainRage") } end

	line("Used when you become Poisoned", { flag("OurNoNumber") })      -- (whatever read it before goes)
	special["^used when (.+)$"] = function(_, w) return { mod("OurBottleOwn", "LIST", { k = "when", text = w }) } end
	own("Cannot be Used manually", "noHand")
	own("This Flask cannot be Used but applies its Effect constantly", "constant")
	own("Recover 350 Life when Used", "lifeOnUse")
	own("Recover 300 Mana when Used", "manaOnUse")
	own("Recover Life equal to 50% of Mana Flask's Recovery Amount when used", "lifeOfMana")
	own("Recover Mana equal to 20% of Life Flask's Recovery Amount when used", "manaOfLife")
	own("100% more Recovery if used while on Low Mana", "lowMana")
	own("100% more Recovery if used while on Low Life", "lowLife", function(n) return { mod("FlaskLifeRecoveryLowLife", "MORE", n, when("LowLife")) } end)
	own("Removes 15% of Mana Recovered from Life when used", "costsLife")
	own("Removes 15% of Life Recovered from Mana when used", "costsMana")
	own("Grants 80% of Life Recovery to Minions", "minions")
	-- (the calculator counts what such a flask recovers each second while it is up)
	local function stays(kind, ...) local m = flag(kind .. "FlaskEffectNotRemoved", ...) return function() return { copyTable(m) } end end
	own("Effect is not removed when Unreserved Life is Filled", "staysLife", stays("Life"))
	own("Effect is not removed when Unreserved Mana is Filled", "staysMana", stays("Mana"))
	own("Energy Shield Recharge starts on use", "recharge")
	own("Grants a Frenzy Charge on use", "Frenzy")
	own("Grants a Power Charge on use", "Power")
	own("Grants an Endurance Charge on use", "Endurance")
	own("Grants up to your maximum Rage on use", "fullRage", rage)
	own("20% Chance to gain a charge when you kill an enemy", "onKill")
	own("Gain 5 Rage when Hit by an Enemy during effect", "rageHit", rage)
	own("Creates Ignited Ground for 4 seconds when used, Igniting enemies as though dealing Fire damage equal to 500% of your maximum Life", "ignited")
	own("Creates Consecrated Ground on use", "consecrated")
	own("Also grants 500 Guard", "guard")
	-- (two lines on the item)
	own("Lose 50% of current Runic Ward when Effect ends to gain", "wardLoss")
	own("200% of that amount as Guard for 10 seconds", "wardGuard")
	own("Gain Guard equal to Current Runic Ward for 4 seconds when Effect ends", "wardCopy")
	own("Every 3 seconds during Effect, deal 100% of Mana spent in those seconds as Chaos Damage to Enemies within 3 metres", "manaBurst")
	own("Deals 25% of current Mana as Chaos Damage to you when Effect ends", "manaHurts")
	own("Mana Recovery from Flasks can Overflow maximum Mana during Effect", "overMana")
	own("Gains 2 Charges when you use a skill per 1% of maximum Life in that Skill's Upfront Cost", "lifeCost")
	own("Skills have 100% longer Perfect Timing window during effect", "perfect", function(n) return { mod("PerfectTiming", "INC", n) } end)
	-- (while it lasts: also the Charm Empowerment of the same name, always. tools/eng_words/passives.lua has the sum)
	local function chaosBack(n) return { mod("OurChaosPrevented", "BASE", n) } end
	own("50% of Chaos damage you prevent when Hit Recouped as Life and Mana during effect", "chaosBack", chaosBack)
	line("10% of Chaos damage you prevent when Hit Recouped as Life and Mana", chaosBack)

	all("Life Recovery from Flasks can Overflow Maximum Life", "overLife")
	all("Energy Shield Recharge starts when you use a Mana Flask", "rechargeMana")
	all("Gain 3 Life Flask Charges when you Consume a Corpse", "corpseLife")
	all("Gain 3 Mana Flask Charges when you Consume a Corpse", "corpseMana")
	all("Cannot use Life Flasks", "noLife")
	all("Recovery from your Life Flasks cannot be applied to anything other than you", "onlyYou")
	all("Use a Random Charm when you Deflect a Hit", "deflectCharm")
	all("Trigger Geyser Skill when you use a Flask", "geyser")
	all("Your Life Flask also applies to your Minions", "allMinions")
	all("Life Recovery from your Flasks also applies to your Companions", "companions")
	all("Your Companions use your Life Flasks when reaching Low Life", "companionsLow")
	all("50% of Charges consumed by used Charms are granted to your Life Flasks", "toFlasks")
	all("50% of Charges consumed by used Life Flasks are granted to your Charms", "toCharms")
	line("50% increased Corrupted Charms effect duration", function(n) return { mod("OurCorruptedCharmDuration", "INC", n) } end)
	line("Mana Recovery other than Regeneration cannot Recover Mana", { flag("OurManaOnlyRegen") })
	all("When you cast a Spell, set a Mana Flask with greater than 50% of maximum Charges remaining to 50%", "vile")
	line("That Spell deals 2% more Chaos Damage over Time per Flask Charge removed this way", function(n)
		return { mod("ChaosDamage", "MORE", n, nil, ModFlag.Dot, KeywordFlag.Spell, { type = "Multiplier", var = "OurFlaskChargesTaken" }) } end, true)
	all("Consume all Power Charges every 8 seconds to cause Mana Flasks to gain 20 Flask Charges per Power Charge Consumed", "powerCharges")
	all("Life Flask Effects are not removed when Unreserved Life is Filled", "staysLife", stays("Life"))
	all("Mana Flask Effects are not removed when Unreserved Mana is Filled if used while on Low Mana", "staysManaLow", stays("Mana", when("LowMana")))
	all("Remove Bleeding on you when you use a Life Flask", "cureBleeding")
	all("Remove Corrupted Blood from you when you use a Life Flask", "cureCorrupted Blood")
	all("Remove Poison on you when you use a Life Flask", "curePoison")
	for _, a in ipairs({ "Chill", "Ignite", "Shock" }) do all("Remove " .. a .. " on you when you use a Mana Flask", "Cure" .. a) end
	all("Remove a Curse on you when you use a Mana Flask", "Curea Curse")
	all("10% chance when a Charm is used to use another Charm without consuming Charges", "another")
	all("Grenade Skills require consuming 10 Mana Flask charges", "grenades")
	all("Gain Onslaught when you use a Flask", "onslaught")
	all("Overgrow allied Plants in your Presence when you use a Flask", "overgrow")
	all("Can instead consume 20% of maximum Mana to trigger Charms with insufficient charges", "manaForCharms")
	all("Life Flask Effects do not Queue", "noQueue")
	line("Life Flasks also recover Mana", { mod("OurLifeFlaskToMana", "BASE", 100) })
	line("Mana Flasks also recover Life", { mod("OurManaFlaskToLife", "BASE", 100) })
	line("Gain 5 Rage when any Life Flask effect ends if you have at least 200 Strength", function(n, least)
		return { mod("OurEach", "LIST", { when = "a Life Flask's effect ends", what = "rage", n = n, keyOfScaledMod = "n" }, { type = "StatThreshold", stat = "Str", threshold = least }), flag("Condition:CanGainRage") } end)
	line("Gain 5 Rage when any Life Flask effect ends", function(n)
		return { mod("OurEach", "LIST", { when = "a Life Flask's effect ends", what = "rage", n = n, keyOfScaledMod = "n" }), flag("Condition:CanGainRage") } end)
	line("Skills which require Glory generate 10 Glory every second if you have used a Life Flask Recently", function(n) return { mod("OurTotal:Glory your Skills gain each second by themselves", "BASE", n, when("UsingLifeFlask")) } end)
	-- Guard from what a flask recovers: the calculator has the sum for a flask that is up; here as long as "Is your Guard up?" is ticked
	line("Using a Mana Flask grants Guard equal to 100% of Flask's recovery amount for 4 seconds", function(n) return { mod("GuardFromManaFlaskRecovery", "BASE", n), flag("OurAsksGuard", when("OurGuardUp")) } end)
	line("Life Flasks applied to you grant Guard for 4 seconds equal to 8% of the Life Recovery they apply", function(_, n) return { mod("GuardFromLifeFlaskRecovery", "BASE", n), flag("OurAsksGuard", when("OurGuardUp")) } end)
	L.O.counts("GuardFromManaFlaskRecovery")
	-- Charm Empowerments (Data/CharmEmpowerments.lua)
	for _, c in ipairs({ "Power", "Frenzy", "Endurance" }) do
		line("Gain a" .. (c == "Endurance" and "n " or " ") .. c .. " Charge every 10 seconds", function(n) return { mod(ourTotalRow(c .. " Charges you gain by yourself each minute", ""), "BASE", 60 / n) } end)
	end
	line("You are Possessed by random Azmeri Spirits, changing every 20 seconds", { flag("OurSpiritCharm", when("OurSpiritAsked")) })
	line("20% chance to gain Onslaught for 4 seconds on Kill", function(n) return { mod(ourTotalRow("Chance of Onslaught on a kill", "%"), "BASE", n), flag("Condition:Onslaught", when("KilledRecently")) } end)
	line("10% chance for Energy Shield Recharge to start when you Kill an Enemy", function(n) return { mod(ourTotalRow("Chance that a kill starts your Energy Shield Recharge", "%"), "BASE", n) } end)
	line("Drop Ignited Ground while moving, which lasts 8 seconds and Ignites as though dealing Fire Damage equal to 20% of your maximum Life", function(_, n)
		return { mod("OurEach", "LIST", { when = "an enemy stands on the Ignited Ground you leave behind", what = "burn", n = n, keyOfScaledMod = "n" }) } end)

	-- An Ignite as though a Hit of so much Fire Damage: 20% of it each second, with your Ignite's Magnitude, through the enemy's resistance
	function ourBurn(env, hit)
		local modDB, enemyDB, out = env.modDB, env.enemyDB, env.player.output
		local cfg = { flags = 0, keywordFlags = KeywordFlag.Ignite }
		local each = hit * 0.2 * calcLib.mod(modDB, cfg, "AilmentMagnitude")
		local resist = math.min(enemyDB:Sum("BASE", nil, "FireResist", "ElementalResist"), 75)
		return each * (1 - resist / 100) * calcLib.mod(enemyDB, nil, "DamageTaken", "FireDamageTaken", "ElementalDamageTaken", "DamageTakenOverTime", "FireDamageTakenOverTime")
	end

	-- one whose effect is always on: by its own words, or a Life Flask with Reverie
	function ourAlwaysOn(item, modDB)
		for _, v in ipairs(ourOwn(item)) do if v.k == "constant" then return true end end
		return item.type == "Flask" and item.base.flask.life and item.rarity ~= "UNIQUE" and modDB:Flag(nil, "OurLifeFlasksConstant") or false
	end
	-- Before the flasks that are up are added in (CalcPerform.lua): Guard from the best worn flask, when you say your Guard is up
	function ourFlaskGuard(env, modDB, add)
		-- a flask that is always on is up and was never used (rules.lua, usedFlask)
		local used, on = {}, false
		for item in pairs(env.flasks) do
			on = true
			if not ourAlwaysOn(item, modDB) then used.Flask = true if item.base.flask.life then used.LifeFlask = true end if item.base.flask.mana then used.ManaFlask = true end end
		end
		local input = env.configInput or {}
		if on and not input.conditionUsingFlask and not input.conditionUsingLifeFlask and not input.conditionUsingManaFlask then
			for _, k in ipairs({ "Flask", "LifeFlask", "ManaFlask" }) do if not used[k] and not input["conditionUsed" .. k .. "InPast8Sec"] then modDB:NewMod("Condition:Our" .. k .. "NotUsed", "FLAG", true, "Flasks") end end
		end
		if not modDB:Flag(nil, "Condition:OurGuardUp") then return end
		for _, w in ipairs(env.ourWorn or {}) do
			local item = w.item
			if item.type == "Flask" and not env.flasks[item] then for _, r in ipairs({ "Life", "Mana" }) do if item.base.flask[r:lower()] then add(r, item) end end end
			if item.type == "Charm" then for _, v in ipairs(ourOwn(item)) do if v.k == "guard" then modDB:NewMod("GuardAbsorbRate", "BASE", 100, item.name) modDB:NewMod("GuardAbsorbLimit", "MAX", v.n, item.name) end end end
			if item.type == "Flask" then
				local loss, share = 0, 0
				for _, v in ipairs(ourOwn(item)) do if v.k == "wardLoss" then loss = v.n elseif v.k == "wardGuard" then share = v.n elseif v.k == "wardCopy" then loss, share = 100, 100 end end
				if loss * share > 0 then env.ourWardGuard = math.max(env.ourWardGuard or 0, loss * share / 10000) end
			end
		end
	end

	-- what a flask or charm says of itself
	function ourOwn(item)
		local list = {}
		for _, k in ipairs({ "enchantModLines", "implicitModLines", "explicitModLines" }) do
			for _, l in ipairs(item[k] or {}) do
				if not item.CheckModLineVariant or item:CheckModLineVariant(l) then
					for _, m in ipairs(l.modList or {}) do if m.name == "OurBottleOwn" then
						if m.value.k == "when" then m.value.text = tostring(l.line):match("[Uu]sed when (.+)$") or m.value.text end      -- (as the game writes it)
						list[#list + 1] = m.value
					end end
				end
			end
		end
		return list
	end
	-- Which are up: the calculator's own tick, one that is always on, or the page's setting. Called for every worn flask and charm (CalcSetup.lua)
	function ourUp(env, slotName, item)
		local always = false
		for _, v in ipairs(ourOwn(item)) do if v.k == "constant" then always = true end end
		if not always and item.type == "Flask" and item.base.flask.life and item.rarity ~= "UNIQUE" then
			for _, s in pairs(env.build and env.build.itemsTab.orderedSlots or {}) do
				local i = s.selItemId and s.selItemId ~= 0 and env.build.itemsTab.items[s.selItemId]
				for _, m in ipairs(i and s.slotName == "Body Armour" and i.modList or {}) do if m.name == "OurLifeFlasksConstant" then always = true end end
			end
		end
		return always or env.configInput and env.configInput["ourUp" .. slotName:gsub(" ", "")] and true or false
	end

	-- The rest of a row: "when" and the sentences of "also". es: the rows of headless.lua flaskLines, each with its item
	function ourBottleWords(rows, env, out)
		local db, player = env.modDB, env.player
		local function n(v) return formatNumSep(string.format("%d", math.floor(v + 0.5))) end
		local life, mana = out.Life or 0, out.Mana or 0
		local function total(what)
			local most
			for _, r in ipairs(rows) do if r.kind == "Flask" and r.base[what] and r.e[what] then most = math.max(most or 0, r.e[what]) end end
			return most
		end
		local recharge = "your Energy Shield starts to Recharge" .. ((out.EnergyShieldRecharge or 0) > 0 and ", " .. n(out.EnergyShieldRecharge) .. " a second" or "")
		local everyone = {}
		for _, v in ipairs(db:List(nil, "OurBottle")) do everyone[#everyone + 1] = v end
		for _, r in ipairs(rows) do
			local e, also = r.e, {}
			local function add(...) also[#also + 1] = string.format(...) end
			local isLife, isMana, charm = r.base.life and r.kind == "Flask", r.base.mana and r.kind == "Flask", r.kind == "Charm"
			if isMana and db:Flag(nil, "OurManaOnlyRegen") and (e.mana or 0) > 0 then e.mana, e.manaNow = nil, nil add("gives no mana: only Regeneration does") end
			if isLife and e.mana and db:Flag(nil, "OurManaOnlyRegen") then e.mana = nil end
			for _, v in ipairs(r.own) do
				local k = v.k
				if k == "when" then e.when = v.text
				elseif k == "noHand" then e.noHand = true
				elseif k == "lifeOnUse" then add("%s life at once", n(v.n))
				elseif k == "manaOnUse" then if not db:Flag(nil, "OurManaOnlyRegen") then add("%s mana at once", n(v.n)) end
				elseif k == "lifeOfMana" then local t = total("mana") add(t and "%s life at once" or "life from your Mana Flask, but none is worn", t and n(t * v.n / 100))
				elseif k == "manaOfLife" then local t = total("life") add(t and "%s mana at once" or "mana from your Life Flask, but none is worn", t and n(t * v.n / 100))
				elseif k == "lowMana" or k == "lowLife" then
					for _, x in ipairs({ "life", "mana" }) do if e[x] then add("%s %s when used on Low %s", n(e[x] * (1 + v.n / 100)), x, k == "lowMana" and "Mana" or "Life") end end
				elseif k == "costsLife" then if e.mana then add("takes %s life", n(e.mana * v.n / 100)) end
				elseif k == "costsMana" then if e.life then add("takes %s mana", n(e.life * v.n / 100)) end
				elseif k == "minions" then if e.life then add("%s life to each of your Minions", n(e.life * v.n / 100)) end
				elseif k == "staysLife" then add("goes on when your Life is full")
				elseif k == "staysMana" then add("goes on when your Mana is full")
				elseif k == "recharge" then add("%s", recharge)
				elseif k == "Frenzy" or k == "Power" or k == "Endurance" then add("gives a%s %s Charge", k == "Endurance" and "n" or "", k)
				elseif k == "fullRage" then add("fills your Rage: %s", n(out.MaximumRage or 30))
				elseif k == "onKill" then add("%s%% chance of a charge for each kill", n(v.n))
				elseif k == "rageHit" then add("%s Rage each time an enemy Hits you while it lasts", n(v.n))
				elseif k == "ignited" then add("Ignited Ground for %s seconds: an enemy on it burns for %s a second", n(v.n), n(ourBurn(env, life * v.m / 100)))
				elseif k == "consecrated" then add("Consecrated Ground: %s life a second, and Curses on you are half as strong", n(life * 0.05 * calcLib.mod(db, nil, "LifeRegen") * (out.LifeRecoveryRateMod or 1)))
				elseif k == "guard" then add("%s Guard", n(math.min(v.n, life * 2)))
				elseif k == "wardLoss" then r.loss = v.n
				elseif k == "wardCopy" then add("gives %s Guard for %s seconds at its end", n(math.min(out.Ward or 0, life * 2)), n(v.n))
				elseif k == "wardGuard" then local ward = (out.Ward or 0) * (r.loss or 0) / 100 add("takes %s Runic Ward at its end and gives %s Guard for %s seconds", n(ward), n(math.min(ward * v.n / 100, life * 2)), n(v.m))
				elseif k == "manaBurst" then add("every %s seconds %s Chaos Damage to enemies near you, from the mana your main Skill spends", n(v.n), n((out.ManaPerSecondCost or 0) * v.n * v.m / 100))
				elseif k == "manaHurts" then add("%s Chaos Damage to you at its end if your Mana is full, less your resistance", n((out.ManaUnreserved or mana) * v.n / 100))
				elseif k == "overMana" then e.manaOver = math.floor(mana * 1.5 + 0.5)
				elseif k == "lifeCost" then
					local pct = life > 0 and math.floor((out.LifeCost or 0) / life * 100) or 0
					add("gains %s charges each time you use your main Skill", n(pct * v.n))
				elseif k == "perfect" then add("the window for Perfect Timing is %s%% longer while it lasts", n(v.n))
				elseif k == "chaosBack" then
					local stop = math.max(math.min(out.ChaosResist or 0, 100), 0)
					add("of a Hit of 1,000 Chaos Damage you stop %s, and get %s life and mana back", n(stop * 10), n(stop * 10 * v.n / 100))
				end
			end
			if charm and not e.when then e.when = tostring(r.item.base.implicit or ""):match("Used when ([^\n]+)") end      -- (a charm typed without its own line)
			for _, v in ipairs(everyone) do
				local k = v.k
				if isLife then
					if k == "overLife" and e.life then e.lifeOver = math.floor(life * 1.5 + 0.5)
					elseif k == "corpseLife" then add("%s charges for each Corpse you consume", n(v.n))
					elseif k == "noLife" and not e.constant then e.off = true
					elseif k == "allMinions" and e.life and not db:Flag(nil, "OurOnlyYou") then add("your Minions get the %s life too", n(e.life))
					elseif k == "companions" and e.life then add("your Companions get the %s life too", n(e.life))
					elseif k == "companionsLow" then add("your Companion uses it when it is on Low Life")
					elseif k == "toCharms" and e.used then add("each use gives your Charms %s charges", n(e.used * v.n / 100))
					elseif k == "staysLife" then add("goes on when your Life is full")
					elseif k == "noQueue" then add("a second use runs beside the first")
					end
				elseif isMana then
					if k == "rechargeMana" then add("%s", recharge)
					elseif k == "corpseMana" then add("%s charges for each Corpse you consume", n(v.n))
					elseif k == "vile" and e.max then add("a Spell takes it down from %s to %s charges", n(e.max), n(math.floor(e.max * v.n / 100)))
					elseif k == "powerCharges" then add("%s charges every %s seconds for each Power Charge you have", n(v.m), n(v.n))
					elseif k == "staysManaLow" then add("goes on when your Mana is full if you use it on Low Mana")
					elseif k == "grenades" then add("each Grenade Skill takes %s charges%s", n(v.n), e.max and ": " .. math.floor(e.max / v.n) .. " when full" or "")
					elseif k:match("^Cure") then add("removes %s from you", (k:gsub("^Cure", "")))
					end
				elseif charm and not e.off then
					if k == "deflectCharm" then add("may be used when you Deflect a Hit")
					elseif k == "toFlasks" and e.used then add("each use gives your Life Flask %s charges", n(e.used * v.n / 100))
					elseif k == "another" then add("%s%% chance that another Charm is used with it for free", n(v.n))
					elseif k == "manaForCharms" and (e.used or 0) > 0 then add("takes %s mana instead when it has too few charges", n(mana * v.n / 100))
					end
				end
				if not charm then
					if k == "geyser" then add("sets off your Geyser")
					elseif k == "onslaught" then add("gives Onslaught")
					elseif k == "overgrow" then add("Overgrows your Plants")
					elseif isLife and k:match("^cure") then add("removes %s from you", (k:gsub("^cure", ""))) end
				end
			end
			if not charm then
				local what = isLife and "Life" or "Mana"
				local guard = db:Sum("BASE", nil, "GuardFrom" .. what .. "FlaskRecovery")
				if guard > 0 and r.raw[what] then add("%s Guard for 4 seconds", n(math.min(r.raw[what] * guard / 100, life * 2))) end
				local slow = isMana and db:Sum("BASE", nil, "OurManaFlaskSlowGain") or 0
				if slow > 0 then add("gains %s more charges a second while it has less than 10", string.format("%g", slow)) end
			end
			if #also > 0 then e.also = also end
		end
	end
	return
end

----------------------------------------------------------------------------------------------------------------------------- settings
local check, count, have = L.check, L.count, L.have
local list = {}
for _, k in ipairs({ "Flask 1", "Flask 2", "Charm 1", "Charm 2", "Charm 3", "Charm 4", "Charm 5", "Charm 6" }) do
	list[#list + 1] = { var = "ourUp" .. k:gsub(" ", ""), type = "check", label = "Is your " .. k .. " up?", ourSlot = k, tooltip = "Counts what it gives while it lasts. It does not last all the time, so this shows those moments and not a whole fight. Off: only its own row below knows of it.", ifFlag = "OurNever", apply = function() end }
end
if not have.multiplierOurFlaskChargesTaken then
	local o = count("multiplierOurFlaskChargesTaken", "# of charges the Spell takes from your Mana Flasks:", "OurFlaskChargesTaken", "Vile Communion: a Mana Flask that is more than half full is set to half, and each charge it loses gives that Spell 2% more Chaos Damage over Time. Left empty, none is counted.")
	o.ourOffer = "OurFlaskChargesTaken"
	list[#list + 1] = o
end
return list
