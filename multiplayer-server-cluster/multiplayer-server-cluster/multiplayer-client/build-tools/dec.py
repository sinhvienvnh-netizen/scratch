import json, sys
d = json.load(open(sys.argv[1], encoding='utf-8'))
T = {t['name']: t for t in d['targets']}
t = T[sys.argv[2]]; B = t['blocks']
def menu(bid):
    b = B.get(bid)
    if not b: return '?'
    for v in b['fields'].values(): return v[0]
def inp(b, k):
    if k not in b['inputs']: return ''
    v = b['inputs'][k]
    if isinstance(v, list) and len(v) > 1:
        x = v[1]
        if isinstance(x, list): return str(x[1])
        if isinstance(x, str):
            xb = B.get(x)
            if xb and xb.get('shadow') and not xb['inputs']: return menu(x)
            return rep(x)
    return ''
def rep(bid):
    b = B.get(bid)
    if not b: return '?' + str(bid)
    op = b['opcode']; f = b['fields']
    if op == 'data_variable': return f['VARIABLE'][0]
    if op == 'data_itemoflist': return f"item({inp(b,'INDEX')} of {f['LIST'][0]})"
    if op == 'data_lengthoflist': return f"len({f['LIST'][0]})"
    bin_ = {'operator_add': '+', 'operator_subtract': '-', 'operator_multiply': '*', 'operator_divide': '/', 'operator_lt': '<', 'operator_gt': '>', 'operator_equals': '=', 'operator_and': ' and ', 'operator_or': ' or ', 'operator_mod': ' mod '}
    if op in bin_:
        a = inp(b, 'NUM1') or inp(b, 'OPERAND1'); c = inp(b, 'NUM2') or inp(b, 'OPERAND2')
        return f"({a}{bin_[op]}{c})"
    if op == 'operator_not': return f"not({inp(b,'OPERAND')})"
    if op == 'operator_random': return f"rand({inp(b,'FROM')},{inp(b,'TO')})"
    if op == 'operator_mathop': return f"{f['OPERATOR'][0]}({inp(b,'NUM')})"
    if op == 'sensing_touchingobject': return f"touching({inp(b,'TOUCHINGOBJECTMENU')})"
    if op == 'sensing_touchingcolor': return "touchingcolor"
    if op == 'sensing_distanceto': return f"dist({inp(b,'DISTANCETOMENU')})"
    if op == 'motion_xposition': return 'xpos'
    if op == 'motion_yposition': return 'ypos'
    if op == 'motion_direction': return 'dir'
    if op == 'sensing_timer': return 'timer'
    if op == 'argument_reporter_string_number': return '<' + f['VALUE'][0] + '>'
    return op
def stack(bid, dep):
    o = []
    p = '  ' * dep
    while bid:
        b = B[bid]; op = b['opcode']; f = b['fields']
        if op == 'control_if': o.append(f"{p}[{bid}] if {inp(b,'CONDITION')}:"); o += sub(b, 'SUBSTACK', dep + 1)
        elif op == 'control_if_else': o.append(f"{p}[{bid}] if {inp(b,'CONDITION')}:"); o += sub(b, 'SUBSTACK', dep + 1); o.append(p + 'else:'); o += sub(b, 'SUBSTACK2', dep + 1)
        elif op in ('control_repeat', 'control_repeat_until', 'control_forever'):
            o.append(f"{p}[{bid}] {op[8:]} {inp(b,'TIMES') or inp(b,'CONDITION')}:"); o += sub(b, 'SUBSTACK', dep + 1)
        elif op == 'control_wait_until': o.append(f"{p}[{bid}] wait until {inp(b,'CONDITION')}")
        elif op == 'control_wait': o.append(f"{p}[{bid}] wait {inp(b,'DURATION')}")
        elif op == 'data_setvariableto': o.append(f"{p}[{bid}] set {f['VARIABLE'][0]} = {inp(b,'VALUE')}")
        elif op == 'data_changevariableby': o.append(f"{p}[{bid}] change {f['VARIABLE'][0]} by {inp(b,'VALUE')}")
        elif op == 'data_replaceitemoflist': o.append(f"{p}[{bid}] replace {inp(b,'INDEX')} of {f['LIST'][0]} = {inp(b,'ITEM')}")
        elif op == 'data_addtolist': o.append(f"{p}[{bid}] add {inp(b,'ITEM')} to {f['LIST'][0]}")
        elif op == 'motion_gotoxy': o.append(f"{p}[{bid}] goto {inp(b,'X')},{inp(b,'Y')}")
        elif op == 'motion_changexby': o.append(f"{p}[{bid}] changeX {inp(b,'DX')}")
        elif op == 'motion_changeyby': o.append(f"{p}[{bid}] changeY {inp(b,'DY')}")
        elif op == 'motion_movesteps': o.append(f"{p}[{bid}] move {inp(b,'STEPS')}")
        elif op == 'motion_turnright': o.append(f"{p}[{bid}] turnR {inp(b,'DEGREES')}")
        elif op == 'motion_turnleft': o.append(f"{p}[{bid}] turnL {inp(b,'DEGREES')}")
        elif op == 'motion_pointindirection': o.append(f"{p}[{bid}] pointDir {inp(b,'DIRECTION')}")
        elif op == 'motion_pointtowards': o.append(f"{p}[{bid}] pointTowards {inp(b,'TOWARDS')}")
        elif op == 'event_broadcast': o.append(f"{p}[{bid}] broadcast {inp(b,'BROADCAST_INPUT')}")
        elif op == 'control_create_clone_of': o.append(f"{p}[{bid}] clone {inp(b,'CLONE_OPTION')}")
        else: o.append(f"{p}[{bid}] {op} {f or ''} {[(k, inp(b,k)) for k in b['inputs'] if k not in ('SUBSTACK','SUBSTACK2')] or ''}")
        bid = b['next']
    return o
def sub(b, k, dep):
    v = b['inputs'].get(k)
    return stack(v[1], dep) if v and isinstance(v[1], str) else []
for bid, b in B.items():
    if b['topLevel']:
        print(f"\n== HAT [{bid}] {b['opcode']} {b['fields'] or ''}")
        print('\n'.join(stack(b['next'], 1)))
