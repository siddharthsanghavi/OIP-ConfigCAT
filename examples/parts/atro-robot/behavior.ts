// Written from the module list in src/core/hardware/packs/atro.ts: change that, then run
// `npx vitest run src/sim/atroRobot.test.ts --update` and `npm run parts:record`.
//
// ATRO 6-Axis Robot - a robot. The controller is the app's: it runs the jobs and waypoints set in the Inspector, takes the
// PLC's job number and Execute, and moves the arm. This script declares the robot and the settings it reads.
const PIECES = [
  {"link":"module1","kind":"turnBase","r":0.066,"a":0.166,"b":0,"near":false},
  {"link":"module2","kind":"motor","r":0.066,"a":0.1122,"b":0.1122,"near":false},
  {"link":"module3","kind":"angle","r":0.066,"a":0.099,"b":0.4,"near":false},
  {"link":"module4","kind":"motor","r":0.054,"a":0.0918,"b":0.0918,"near":false},
  {"link":"module5","kind":"motor","r":0.054,"a":0.0918,"b":0.0918,"near":false},
  {"link":"module6","kind":"straight","r":0.054,"a":0.25,"b":0,"near":false},
  {"link":"module7","kind":"motor","r":0.044,"a":0.0748,"b":0.0748,"near":false},
  {"link":"module8","kind":"motor","r":0.044,"a":0.0748,"b":0.0748,"near":false},
  {"link":"module9","kind":"flange","r":0.044,"a":0.03,"b":0,"near":false},
]

// a turned piece along +Y from y0 to y1, its edges eased, and the same laid along +X at height y
const turned = (g, r, y0, y1, e = 0.004) => g.lathe([[0, y0], [r - e, y0], [r, y0 + e], [r, y1 - e], [r - e, y1], [0, y1]], { segments: 40 })
const laid = (g, desc, y) => g.transform(desc, { rotate: [0, 0, -Math.SQRT1_2, Math.SQRT1_2], translate: [0, y, 0] })
const circle = (r) => Array.from({ length: 32 }, (_, i) => [r * Math.cos((i * Math.PI) / 16), r * Math.sin((i * Math.PI) / 16)])
const bolts = (g, n, at, r, y0, y1) => Array.from({ length: n }, (_, i) => g.lathe([[0, y0], [r, y0], [r, y1], [0, y1]], { segments: 6, smooth: false, center: [at * Math.cos((2 * Math.PI * (i + 0.5)) / n), 0, at * Math.sin((2 * Math.PI * (i + 0.5)) / n)] }))
const COLLAR = 0.014 // the clamping ring at a face
const LIGHT = 0.006 // the status light round a joint

function drawModule(g, p) {
  const { kind, r, a, b, near } = p
  const shell = []
  const metal = []
  const dark = []
  const ring = []
  if (kind === 'base' || kind === 'turnBase') {
    metal.push(turned(g, r * 1.55, 0, 0.018))
    dark.push(...bolts(g, 8, r * 1.33, 0.006, 0.018, 0.025))
    shell.push(g.lathe([[0, 0.018], [r * 1.16, 0.018], [r * 1.08, 0.04], [r, a * 0.6], [r, a - COLLAR], [0, a - COLLAR]], { segments: 40 }))
    // the plug for supply and data
    dark.push(g.bevelBox([0.03, 0.04, 0.05], [-r * 1.1 - 0.008, 0.045, 0], 0.004))
    metal.push(turned(g, r * 0.96, a - COLLAR, a, 0.002))
    if (kind === 'turnBase') ring.push(turned(g, r * 1.015, a - COLLAR - LIGHT, a - COLLAR, 0.001))
  } else if (kind === 'motor') {
    // the housing lies along the joint's axis, the joint at its far end, and a neck runs from the other face to it
    const [housing, neck] = near ? [a, b] : [b, a]
    const onHousing = near
      ? (d) => g.transform(d, { rotate: [0, 0, 1, 0], translate: [0, a, 0] })
      : (d) => laid(g, d, a)
    const onNeck = near ? (d) => g.transform(d, { rotate: [0, 0, Math.SQRT1_2, Math.SQRT1_2], translate: [b, a, 0] }) : (d) => d
    const light = housing - COLLAR - LIGHT
    shell.push(onHousing(turned(g, r * 1.04, -r * 0.9, light, 0.006)), onNeck(turned(g, r * 0.94, COLLAR, neck, 0.002)))
    dark.push(onHousing(g.lathe([[0, -r * 1.12], [r * 0.7, -r * 1.12], [r * 0.98, -r * 0.98], [r * 0.98, -r * 0.9], [0, -r * 0.9]], { segments: 40 })))
    ring.push(onHousing(turned(g, r * 1.055, light, light + LIGHT, 0.001)))
    metal.push(onHousing(turned(g, r * 0.96, light + LIGHT, housing, 0.002)), onNeck(turned(g, r, 0, COLLAR, 0.002)))
  } else if (kind === 'angle') {
    metal.push(turned(g, r, 0, COLLAR, 0.002), laid(g, turned(g, r, b - COLLAR, b, 0.002), a))
    shell.push(g.sweep(circle(r * 0.9), g.fillet([[0, COLLAR / 2, 0], [0, a, 0], [b - COLLAR / 2, a, 0]], Math.min(a, b) * 0.85, 10), { caps: true, frame: 'transport' }))
  } else if (kind === 'straight') {
    metal.push(turned(g, r, 0, COLLAR, 0.002), turned(g, r, a - COLLAR, a, 0.002))
    shell.push(turned(g, r * 0.9, COLLAR, a - COLLAR, 0.002))
  } else {
    metal.push(turned(g, r, 0, a, 0.002))
    dark.push(...bolts(g, 4, r * 0.62, 0.003, a, a + 0.002))
  }
  const out = []
  const put = (list, material) => { if (list.length) out.push({ desc: g.merge(...list), material, link: p.link }) }
  put(shell, 'armShell')
  put(metal, 'armMetal')
  put(dark, 'armDark')
  put(ring, 'armRing')
  return out
}

definePart({
  joints: ["j1","j2","j3","j4","j5","j6","toolGrip"],
  grippers: ["gripper"],
  lamps: ["vacuumLamp"],
  robot: {"joints":["j1","j2","j3","j4","j5","j6"],"gripper":"gripper","lamp":"vacuumLamp","tool":"toolMount","gripJoint":{"name":"toolGrip","open":0.05,"closed":-0.05}},
  params: {
    "speed": {
      "type": "number",
      "default": 90,
      "min": 1,
      "max": 360,
      "step": 1,
      "label": "Joint speed (°/s)",
      "group": "Motion",
      "desc": "Top speed along the joint-space path, in degrees per second (millimetres for a sliding joint). Every joint is driven from one path, so they start and arrive together."
    },
    "accel": {
      "type": "number",
      "default": 360,
      "min": 10,
      "max": 3000,
      "step": 10,
      "label": "Joint accel (°/s²)",
      "group": "Motion",
      "desc": "How hard the arm ramps to and from the joint speed."
    },
    "jointSpeeds": {
      "type": "numberList",
      "rows": 1,
      "columns": [
        "J1 °",
        "J2 °",
        "J3 °",
        "J4 °",
        "J5 °",
        "J6 °"
      ],
      "arity": 6,
      "default": [
        [
          0,
          0,
          0,
          0,
          0,
          0
        ]
      ],
      "label": "Speed per joint (°/s)",
      "group": "Motion",
      "desc": "A top speed for each joint, where the arm has joints slower or faster than the rest. 0 leaves a joint at the Joint speed. A move runs as fast as its slowest joint allows."
    },
    "jointAccels": {
      "type": "numberList",
      "rows": 1,
      "columns": [
        "J1 °",
        "J2 °",
        "J3 °",
        "J4 °",
        "J5 °",
        "J6 °"
      ],
      "arity": 6,
      "default": [
        [
          0,
          0,
          0,
          0,
          0,
          0
        ]
      ],
      "label": "Accel per joint (°/s²)",
      "group": "Motion",
      "desc": "An acceleration for each joint. 0 leaves a joint at the Joint accel."
    },
    "blendDeg": {
      "type": "number",
      "unit": "°",
      "default": 10,
      "min": 0,
      "max": 60,
      "step": 1,
      "label": "Corner blend",
      "group": "Motion",
      "desc": "How far before a via point the arm starts cutting the corner. The arm caps it at a third of the move."
    },
    "waypoints": {
      "type": "numberList",
      "columns": [
        "J1 °",
        "J2 °",
        "J3 °",
        "J4 °",
        "J5 °",
        "J6 °"
      ],
      "arity": 6,
      "default": [
        [
          -71.6,
          -15.7,
          180.1,
          0,
          15.8,
          -0.3
        ]
      ],
      "rowNames": "waypointNames",
      "label": "Waypoints",
      "group": "Motion",
      "desc": "The poses this robot knows, one row of joint positions each. Pose the arm with the viewport gizmo and use Capture Pose to add one."
    },
    "waypointNames": {
      "type": "string",
      "default": "Home",
      "hidden": true,
      "label": "Waypoint names"
    },
    "blendWaypoints": {
      "type": "numberList",
      "rowsOf": "waypoints",
      "arity": 1,
      "default": [],
      "label": "Pass-through waypoints (robots without jobs)",
      "group": "Motion",
      "desc": "For a robot with no jobs: the waypoints the arm only passes through, rounding the corner instead of stopping."
    },
    "jobs": {
      "type": "numberList",
      "arity": 5,
      "default": [],
      "program": {
        "names": "jobNames",
        "ops": [
          {
            "code": 1,
            "label": "Move",
            "desc": "Move the arm to a waypoint. Stop arrives exactly and stands still; Blend rounds the corner and carries on into the next move. Speed is a percent of the joint speed: lower it to come down onto a pick or a place.",
            "args": [
              {
                "kind": "row",
                "of": "waypoints",
                "label": "To"
              },
              {
                "kind": "choice",
                "label": "Corner",
                "options": [
                  {
                    "value": 0,
                    "label": "Stop"
                  },
                  {
                    "value": 1,
                    "label": "Blend"
                  }
                ]
              },
              {
                "kind": "number",
                "label": "Speed",
                "unit": "%",
                "min": 1,
                "max": 100,
                "step": 5,
                "default": 100
              }
            ]
          },
          {
            "code": 2,
            "label": "Grip",
            "desc": "Close or open the gripper. The load is held from the step it closes to the step it opens. With Must hold, a closing grip that has nothing in it after a moment is a fault and the job stops there.",
            "args": [
              {
                "kind": "choice",
                "options": [
                  {
                    "value": 1,
                    "label": "On"
                  },
                  {
                    "value": 0,
                    "label": "Off"
                  }
                ]
              },
              {
                "kind": "choice",
                "label": "Check",
                "options": [
                  {
                    "value": 0,
                    "label": "No check"
                  },
                  {
                    "value": 1,
                    "label": "Must hold"
                  }
                ]
              }
            ]
          },
          {
            "code": 3,
            "label": "Wait",
            "desc": "Stand still for a time. The clock stops while the robot is not enabled.",
            "args": [
              {
                "kind": "number",
                "unit": "s",
                "min": 0,
                "step": 0.1,
                "default": 0.5
              }
            ]
          },
          {
            "code": 4,
            "label": "Wait for",
            "desc": "Hold here until one of the robot inputs reads on (or off): a part in place, a zone clear. With a limit above 0, waiting longer than that is a fault and the job stops there.",
            "args": [
              {
                "kind": "choice",
                "options": [
                  {
                    "value": 0,
                    "label": "Input 1",
                    "param": "in1Tag"
                  },
                  {
                    "value": 1,
                    "label": "Input 2",
                    "param": "in2Tag"
                  },
                  {
                    "value": 2,
                    "label": "Input 3",
                    "param": "in3Tag"
                  },
                  {
                    "value": 3,
                    "label": "Input 4",
                    "param": "in4Tag"
                  }
                ]
              },
              {
                "kind": "choice",
                "options": [
                  {
                    "value": 1,
                    "label": "On"
                  },
                  {
                    "value": 0,
                    "label": "Off"
                  }
                ]
              },
              {
                "kind": "number",
                "label": "Limit",
                "unit": "s",
                "min": 0,
                "step": 0.5,
                "default": 0
              }
            ]
          },
          {
            "code": 5,
            "label": "Set",
            "desc": "Switch one of the robot outputs, to tell the PLC what the job has reached.",
            "args": [
              {
                "kind": "choice",
                "options": [
                  {
                    "value": 0,
                    "label": "Output 1",
                    "param": "out1Tag"
                  },
                  {
                    "value": 1,
                    "label": "Output 2",
                    "param": "out2Tag"
                  },
                  {
                    "value": 2,
                    "label": "Output 3",
                    "param": "out3Tag"
                  },
                  {
                    "value": 3,
                    "label": "Output 4",
                    "param": "out4Tag"
                  }
                ]
              },
              {
                "kind": "choice",
                "options": [
                  {
                    "value": 1,
                    "label": "On"
                  },
                  {
                    "value": 0,
                    "label": "Off"
                  }
                ]
              }
            ]
          }
        ]
      },
      "label": "Jobs",
      "desc": "The robot's own programs. The PLC runs one by number (the command tag) and the robot does the whole thing: moves, grip, waits, and the signals it sends back."
    },
    "jobNames": {
      "type": "string",
      "default": "",
      "hidden": true,
      "label": "Job names"
    },
    "pose": {
      "type": "numberList",
      "rows": 1,
      "columns": [
        "J1 °",
        "J2 °",
        "J3 °",
        "J4 °",
        "J5 °",
        "J6 °"
      ],
      "arity": 6,
      "default": [
        [
          -71.6,
          -15.7,
          180.1,
          0,
          15.8,
          -0.3
        ]
      ],
      "label": "Idle pose",
      "group": "Start state",
      "desc": "The pose the robot rests in until its first command."
    },
    "commandTag": {
      "type": "tag",
      "dir": "in",
      "stType": "INT",
      "default": "",
      "label": "Command tag (job number)",
      "group": "Comms",
      "desc": "Which job to run: 1 is the first job. With no tag here, Execute runs job 1. A robot with no jobs takes a waypoint row here instead (0 is the first). Set it before pulsing Execute."
    },
    "executeTag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Execute tag (rising edge runs it)",
      "group": "Comms",
      "desc": "Pulse this false to true to start the job. Holding it true does not repeat it."
    },
    "doneTag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Done tag (the last job has ended)",
      "group": "Comms",
      "desc": "True once a job or a move has ended, until the robot takes the next Execute. False before the first one and while the robot is in fault. To hold a start until the robot can take it, read Ready."
    },
    "readyTag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Ready tag",
      "group": "Comms/Status",
      "desc": "True while the robot would take an Execute now: enabled, idle and not in fault."
    },
    "busyTag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Busy tag",
      "group": "Comms/Status",
      "desc": "True from the Execute the robot takes until its job or move is over."
    },
    "homeTag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "At home tag",
      "group": "Comms/Status",
      "desc": "True while the arm stands still at its first waypoint."
    },
    "faultTag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Fault tag",
      "group": "Comms/Status",
      "desc": "True once a step of a job has failed: a Move whose waypoint is gone, a Wait for past its limit, a Grip set to Must hold that closed on nothing. The job stops at that step, Done and Ready read false, and Execute is ignored until Reset."
    },
    "resetTag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Reset tag (rising edge clears a fault)",
      "group": "Comms/Status",
      "desc": "Pulse this false to true to clear a fault. The robot stays where it stopped, so run a job that takes it home. With no tag here, the next Execute clears the fault and starts."
    },
    "enableTag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Enable tag",
      "group": "Comms",
      "desc": "The robot moves only while this is true: drop it and the arm brakes to a stop and the job holds. Until a program drives it the robot is always enabled.",
      "onlyWhenDriven": true
    },
    "gripperTag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Grip tag",
      "group": "Comms",
      "desc": "For a robot with no jobs: close the gripper while this is true. A robot with jobs grips with its Grip steps."
    },
    "in1Tag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Input 1 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job can wait on (a Wait for step)."
    },
    "out1Tag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Output 1 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job switches (a Set step)."
    },
    "in2Tag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Input 2 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job can wait on (a Wait for step)."
    },
    "out2Tag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Output 2 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job switches (a Set step)."
    },
    "in3Tag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Input 3 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job can wait on (a Wait for step)."
    },
    "out3Tag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Output 3 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job switches (a Set step)."
    },
    "in4Tag": {
      "type": "tag",
      "dir": "in",
      "stType": "BOOL",
      "default": "",
      "label": "Input 4 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job can wait on (a Wait for step)."
    },
    "out4Tag": {
      "type": "tag",
      "dir": "out",
      "stType": "BOOL",
      "default": "",
      "label": "Output 4 tag",
      "group": "Comms/Robot signals",
      "desc": "A signal a job switches (a Set step)."
    },
    "tool": {
      "type": "enum",
      "default": "vacuum",
      "label": "Tool",
      "group": "Tool",
      "desc": "What the robot carries on its flange: a vacuum plate that lifts what is under it, or a clamp gripper whose two paddles close on the sides of a load. Both pick a load of the tool size below.",
      "options": [
        {
          "value": "vacuum",
          "label": "Vacuum plate"
        },
        {
          "value": "gripper",
          "label": "Clamp gripper"
        },
        {
          "value": "none",
          "label": "None"
        }
      ]
    },
    "toolSizeX": {
      "type": "number",
      "default": 0.16,
      "min": 0.1,
      "max": 3,
      "step": 0.01,
      "label": "Tool size X (m)",
      "group": "Tool",
      "desc": "Length of the vacuum plate, or the width of the load the clamp closes on. Size it to the product you pick: it is also the grab reach."
    },
    "toolSizeZ": {
      "type": "number",
      "default": 0.16,
      "min": 0.1,
      "max": 3,
      "step": 0.01,
      "label": "Tool size Z (m)",
      "group": "Tool",
      "desc": "Width of the vacuum plate, or how deep the clamp paddles are."
    },
    "cupPitchX": {
      "type": "number",
      "default": 0.08,
      "min": 0.01,
      "max": 0.5,
      "step": 0.005,
      "label": "Cup pitch X (m)",
      "group": "Tool",
      "desc": "Centre-to-centre spacing of the suction cups along the plate length."
    },
    "cupPitchZ": {
      "type": "number",
      "default": 0.08,
      "min": 0.01,
      "max": 0.5,
      "step": 0.005,
      "label": "Cup pitch Z (m)",
      "group": "Tool",
      "desc": "Centre-to-centre spacing of the suction cups across the plate width."
    },
    "cupMarginX": {
      "type": "number",
      "default": 0.03,
      "min": 0,
      "max": 0.5,
      "step": 0.005,
      "label": "Cup margin X (m)",
      "group": "Tool",
      "desc": "Inset from each end of the plate before the first cup."
    },
    "cupMarginZ": {
      "type": "number",
      "default": 0.03,
      "min": 0,
      "max": 0.5,
      "step": 0.005,
      "label": "Cup margin Z (m)",
      "group": "Tool",
      "desc": "Inset from each side of the plate before the first cup."
    },
    "cupsEnabled": {
      "type": "boolean",
      "default": true,
      "label": "Suction cups",
      "group": "Tool",
      "desc": "Draw the cup grid under the plate. Appearance only."
    },
    "modules": {
      "type": "string",
      "default": "rm3392 rm1332 rl1310:400:180 rm1222 rm1221::90 rl2200:250 rm111 rm111::90 rs1194",
      "hidden": true,
      "label": "Modules"
    }
  },
  geometry(g) {
    return PIECES.flatMap((p) => drawModule(g, p))
  },
  step(ctx) {
    ctx.robot.step()
  },
})
