const icons = {
  "p1": "M12 22v-8M12 16C6 16 3 13 3 7c6 0 9 3 9 9ZM12 12C12 6 15 3 21 3c0 6-3 9-9 9ZM7 22h10",
  "p2": "M2 10v4m4-8v12m4-15v18m4-13v8m4-11v14m4-9v4",
  "p3": "M3 7l8-4 8 4v9l-8 5-8-5ZM6 9v5m5 4 5-3m-5-9 5 3m3-2 3-2",
  "p4": "M2 12h5l3-9 4 18 3-9h5",
  "p5": "M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M9 15l2 2 4-4",
  "p6": "M12 2l9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"
};

export function projectIcon(id) {
  return Object.hasOwn(icons, id) ? icons[id] : 'M3 5h7l2 3h9v12H3Z';
}
