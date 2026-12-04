export type HomeLocale = 'en' | 'zh-CN';

export const homeScenarios = [
  {
    id: 'engineering',
    filename: 'package.xgo',
    source: 'import "strings"\n\nname := "xgo"\nprintln strings.ToUpper(name)',
    go: 'package main\n\nimport (\n    "fmt"\n    "strings"\n)\n\nfunc main() {\n    name := "xgo"\n    fmt.Println(strings.ToUpper(name))\n}',
    expected: 'XGO',
    href: '/docs/interoperability/go',
    en: { word: 'engineering', tab: 'Engineering', plate: 'Go standard library', symbol: 'strings', description: 'Import a Go package and call it directly. Try changing the name in the editor.', link: 'Work with Go' },
    'zh-CN': { word: '工程项目', tab: '工程项目', plate: 'Go 标准库', symbol: 'strings', description: '导入 Go 标准库，用一行调用将名字转成大写。试着改一改代码里的名字。', link: '了解 Go 互操作' },
  },
  {
    id: 'data',
    filename: 'mean.xgo',
    source: 'values := [1.0, 2.0, 3.0, 4.0, 4.0]\ntotal := 0.0\nfor v <- values { total += v }\nprintln total / float64(len(values))',
    go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    values := []float64{1, 2, 3, 4, 4}\n    total := 0.0\n    for _, v := range values { total += v }\n    fmt.Println(total / float64(len(values)))\n}',
    expected: '2.8',
    href: '/docs/applications/data-science',
    en: { word: 'data science', tab: 'Data science', plate: 'Five readings', symbol: 'mean', description: 'Find the mean of five readings. Change the last value to 5, then run the calculation again.', link: 'Use Python with LLGo' },
    'zh-CN': { word: '数据科学', tab: '数据科学', plate: '五个测量值', symbol: 'mean', description: '用五个测量值算出平均数。把最后一个 4 改成 5，再运行一次看看结果。', link: '用 LLGo 调用 Python' },
  },
  {
    id: 'game',
    filename: 'move.xgo',
    source: 'x, step := 0, 8\nx += step * 3\nprintln "x =", x',
    go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    x, step := 0, 8\n    x += step * 3\n    fmt.Println("x =", x)\n}',
    expected: 'x = 24',
    href: '/docs/applications/stem-education',
    en: { word: 'STEM & games', tab: 'STEM & games', plate: 'Three steps', symbol: 'position', description: 'Move three steps of eight pixels and print the new position. Open the SPX lesson to put a sprite on a stage.', link: 'Build with sprites' },
    'zh-CN': { word: 'STEM 与游戏', tab: 'STEM 与游戏', plate: '移动三步', symbol: 'position', description: '每步 8 像素，走三步后打印新坐标。跟着 SPX 教程，把角色放进真实舞台。', link: '用 SPX 编写角色' },
  },
] as const;
