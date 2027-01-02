-- Way of the Stonefist (31 Dec 2026): "Gloves you equip have their Base Type transformed to Fists of Stone while equipped, and their Explicit
-- Modifiers are transformed into more powerful related Modifiers". The game keeps a twin of each modifier under the same id with HandWraps in
-- front (Data/ModItem.lua), tier for tier; what a unique's lines become is on its own page (Modules/OurFists.lua, made by tools/eng_patch.py from
-- web/tree/data/items_poe2db). A line without a twin stays as it is. Where in its range a line was rolled is kept, as nothing says otherwise.
-- Gloves a guide or an account shows as they are when worn (already transformed) keep their lines. Copied to Modules/OurStonefist.lua.
local uniques = LoadModule("Modules/OurFists")
local WORN = { "Global Evasion Rating and Energy Shield", "to Evasion Rating per %d+ player level", "less damage taken while on Low Life", "more Attack damage while on Low Mana",
	"^Attacks Gain [%d%.]+%% of Damage as Extra", "to Maximum %a+ Resistance$", "chance to gain Onslaught for 4 seconds on Hit", "^Gain [%d%.%(%)%-]+%% of %a+ damage as Extra Physical damage",
	"Damage Taken Recouped as Life, Mana and Energy Shield" }

local function bare(line) return (line:gsub("%b{}", ""):gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "#"):gsub("%d+%.?%d*", "#")) end
-- the numbers of a line: { low, high } each
local function numbers(line)
	local out, at = {}, 1
	line = line:gsub("%b{}", "")
	while true do
		local s, e = line:find("%d+%.?%d*", at)
		if not s then return out end
		local a, b, last = line:match("^%((%-?[%d%.]+)%-(%-?[%d%.]+)%)()", s - 1)
		if not a and s > 2 then a, b, last = line:match("^%((%-?[%d%.]+)%-(%-?[%d%.]+)%)()", s - 2) end
		if a then out[#out + 1], at = { tonumber(a), tonumber(b) }, last
		else local n = tonumber(line:sub(s, e)) out[#out + 1], at = { n, n }, e + 1 end
	end
end

local twins
local function index()
	if twins then return twins end
	twins = {}
	for _, set in ipairs({ "Item", "Desecrated", "Exclusive" }) do
		for id, to in pairs(data.itemMods[set] or {}) do
			local plain = type(id) == "string" and id:match("^HandWraps(.+)")
			if plain and not plain:find("^Unique") and not plain:find("^Implicit") then
				local from
				for _, other in ipairs({ "Item", "Desecrated", "Exclusive" }) do from = from or (data.itemMods[other] or {})[plain] end
				if from and from[1] and to[1] then
					local key = {}
					for i, l in ipairs(from) do key[i] = bare(l) end
					twins[#twins + 1] = { id = plain, from = from, to = to, key = key }
				end
			end
		end
	end
	table.sort(twins, function(a, b) if #a.from ~= #b.from then return #a.from > #b.from end return a.id < b.id end)      -- (two lines in one first)
	return twins
end

-- where the rolled lines sit in a twin's ranges, 0 to 1, and how far outside they are
local function fits(t, rolled)
	local share, n, off = 0, 0, 0
	for i, l in ipairs(t.from) do
		local want, have = numbers(l), numbers(rolled[i])
		if #want ~= #have then return end
		for k, r in ipairs(want) do
			local v = (have[k][1] + have[k][2]) / 2
			local low, high = math.min(r[1], r[2]), math.max(r[1], r[2])
			if v < low then off = off + (low - v) / math.max(low, 1) elseif v > high then off = off + (v - high) / math.max(high, 1) end
			if high > low then share, n = share + math.min(math.max((v - low) / (high - low), 0), 1), n + 1 end
		end
	end
	return n > 0 and share / n or 0.5, off
end
local function roll(line, share)
	return (line:gsub("%((%-?[%d%.]+)%-(%-?[%d%.]+)%)", function(a, b)
		local v = tonumber(a) + (tonumber(b) - tonumber(a)) * share
		return (a .. b):find("%.") and string.format("%.2f", v) or tostring(math.floor(v + 0.5))
	end))
end

function ourFistsOfStone(item)
	if item.ourFists ~= nil then return item.ourFists or item end
	item.ourFists = false
	if item.baseName:find("Fists of Stone") then return item end
	local lines = {}
	for _, m in ipairs(item.explicitModLines) do
		if not item.CheckModLineVariant or item:CheckModLineVariant(m) then
			local text = m.range and itemLib.applyRange(m.line, m.range, 1) or m.line
			for l in text:gmatch("[^\n]+") do lines[#lines + 1] = l end
		end
	end
	local worn = false
	for _, l in ipairs(lines) do for _, p in ipairs(WORN) do worn = worn or l:find(p) ~= nil end end
	local out = {}
	if worn then out = lines
	elseif item.title and uniques[item.title] and (item.rarity == "UNIQUE" or item.rarity == "RELIC") then
		for _, l in ipairs(uniques[item.title]) do out[#out + 1] = roll(l, 0.5) end
	else
		local free = {}
		for i = 1, #lines do free[i] = true end
		for size = 2, 1, -1 do
			local again = true
			while again do
				again = false
				local best, bestOff, at, share
				for _, t in ipairs(index()) do
					if #t.from == size then
						local where, rolled, found = {}, {}, 0
						for i, k in ipairs(t.key) do
							for j, l in ipairs(lines) do if free[j] and not rolled[i] and where[1] ~= j and bare(l) == k then where[i], rolled[i], found = j, l, found + 1 end end
						end
						if found == size then      -- (#rolled said 2 with only the second line there, 2 Jan 2027)
							local s, off = fits(t, rolled)
							-- (two lines count as one modifier only where both are inside that one's ranges)
							if s and (size == 1 or off == 0) and (not best or off < bestOff) then best, bestOff, at, share = t, off, where, s end
						end
					end
				end
				if best then
					again = true
					for _, j in ipairs(at) do free[j] = false end
					for _, l in ipairs(best.to) do out[#out + 1] = roll(l, share) end
				end
			end
		end
		for i, l in ipairs(lines) do if free[i] then out[#out + 1] = l end end
	end
	local base = item.baseName:find("^Runeforged") and "Runeforged Fists of Stone" or "Fists of Stone"
	local raw = { "Rarity: " .. item.rarity, item.title or "Gloves", base }
	if item.itemLevel then raw[#raw + 1] = "Item Level: " .. item.itemLevel end
	if item.quality then raw[#raw + 1] = "Quality: " .. item.quality end
	if (item.itemSocketCount or 0) > 0 then
		raw[#raw + 1] = "Sockets: " .. string.rep("S", item.itemSocketCount, " ")
		for i = 1, item.itemSocketCount do raw[#raw + 1] = "Rune: " .. (item.runes[i] or "None") end
	end
	local kept = {}
	for _, m in ipairs(item.runeModLines) do kept[#kept + 1] = "{rune}" .. m.line:gsub("\n", " ") end
	for _, m in ipairs(item.enchantModLines) do kept[#kept + 1] = "{enchant}" .. (m.range and itemLib.applyRange(m.line, m.range, 1) or m.line):gsub("\n", " ") end
	local known = (data.itemBasesByName[base] or {})[1]
	for l in (known and known.implicit or ""):gmatch("[^\n]+") do kept[#kept + 1] = l end
	raw[#raw + 1] = "Implicits: " .. #kept
	for _, l in ipairs(kept) do raw[#raw + 1] = l end
	for _, l in ipairs(out) do raw[#raw + 1] = l end
	if item.corrupted then raw[#raw + 1] = "Corrupted" end
	local ok, made = pcall(function() return new("Item"):Item(table.concat(raw, "\n")) end)
	if ok and made and made.base then
		made:BuildModList()
		made.id, made.ourFists = item.id, false
		item.ourFists = made
		return made
	end
	error("the gloves could not be made into Fists of Stone: " .. tostring(made))
end
