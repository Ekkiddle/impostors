type NodeId = string;
type EdgeId = string;

interface Node {
    id: NodeId;
    point: { x: number; y: number };
}

interface Edge {
    id: EdgeId;
    from: NodeId;
    to: NodeId;
}

interface Graph {
    nodes: Node[];
    edges: Edge[];
    adjacency: Record<NodeId, EdgeId[]>;
}

interface Face {
    id: string;
    nodes: NodeId[];
    edges: EdgeId[];
}

export function createGraph(): Graph {
    return {
        nodes: [],
        edges: [],
        adjacency: {}
    };
};

export function addNode(graph: Graph, node: Node): void {
    graph.nodes.push(node);
    graph.adjacency[node.id] ??= [];
};

export function addEdge(graph: Graph, edge: Edge): void {
    graph.edges.push(edge);
    (graph.adjacency[edge.from] ??= []).push(edge.id);
    (graph.adjacency[edge.to] ??= []).push(edge.id);
};

export function getGraphFaces(graph: Graph): Face[] {
    const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
    const edges = new Map(graph.edges.map((edge) => [edge.id, edge]));

    const discovery = new Map<NodeId, number>();
    const low = new Map<NodeId, number>();
    const bridges = new Set<EdgeId>();
    let discoveryIndex = 0;
    // bridges are edges that, if removed, would disconnect the graph (ie. could never be a room boundary)
    // find via DFS
    const findBridges = (nodeId: NodeId, parentEdgeId: EdgeId | null) => {
        const currentDiscovery = discoveryIndex++;
        discovery.set(nodeId, currentDiscovery);
        low.set(nodeId, currentDiscovery);

        for (const edgeId of graph.adjacency[nodeId] ?? []) {
            if (edgeId === parentEdgeId) continue;
            const edge = edges.get(edgeId);
            if (!edge) continue;
            const neighborId = edge.from === nodeId ? edge.to : edge.from;
            const neighborDiscovery = discovery.get(neighborId);

            if (neighborDiscovery === undefined) {
                findBridges(neighborId, edgeId);
                low.set(nodeId, Math.min(low.get(nodeId)!, low.get(neighborId)!));
                if (low.get(neighborId)! > currentDiscovery) bridges.add(edgeId);
            } else {
                low.set(nodeId, Math.min(low.get(nodeId)!, neighborDiscovery));
            }
        }
    };

    for (const node of graph.nodes) {
        if (!discovery.has(node.id)) findBridges(node.id, null);
    }

    // walk both directions of each edge to find all faces
    const directedEdgeKey = (edgeId: EdgeId, from: NodeId, to: NodeId) => JSON.stringify([edgeId, from, to]);
    const visitedDirectedEdges = new Set<string>();
    const faces: Face[] = [];
    for (const edge of graph.edges) {
        if (bridges.has(edge.id) || !nodes.has(edge.from) || !nodes.has(edge.to)) continue;

        for (const [from, to] of [[edge.from, edge.to], [edge.to, edge.from]] as const) {
            const startKey = directedEdgeKey(edge.id, from, to);
            if (visitedDirectedEdges.has(startKey)) continue;

            const faceNodes: NodeId[] = [];
            const faceEdges: EdgeId[] = [];
            let current = { edgeId: edge.id, from, to };
            let closed = false;

            for (let step = 0; step <= graph.edges.length * 2; step += 1) {
                const currentKey = directedEdgeKey(current.edgeId, current.from, current.to);
                if (currentKey === startKey && faceEdges.length > 0) {
                    closed = true;
                    break;
                }
                if (visitedDirectedEdges.has(currentKey)) break;

                visitedDirectedEdges.add(currentKey);
                faceNodes.push(current.from);
                faceEdges.push(current.edgeId);

                const currentNode = nodes.get(current.to);
                if (!currentNode) break;
                const outgoing = (graph.adjacency[current.to] ?? [])
                    .filter((edgeId) => !bridges.has(edgeId))
                    .map((edgeId) => {
                        const candidate = edges.get(edgeId);
                        if (!candidate) return null;
                        const neighborId = candidate.from === current.to ? candidate.to : candidate.from;
                        const neighbor = nodes.get(neighborId);
                        if (!neighbor) return null;
                        return {
                            edgeId,
                            neighborId,
                            angle: Math.atan2(
                                neighbor.point.y - currentNode.point.y,
                                neighbor.point.x - currentNode.point.x
                            ),
                        };
                    })
                    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
                    .sort((a, b) => a.angle - b.angle || a.edgeId.localeCompare(b.edgeId));

                const reverseIndex = outgoing.findIndex(
                    (candidate) => candidate.edgeId === current.edgeId && candidate.neighborId === current.from
                );
                if (reverseIndex === -1 || outgoing.length === 0) break;

                // SVG coordinates increase downward; taking the previous angle keeps the bounded face on the right.
                const nextIndex = (reverseIndex - 1 + outgoing.length) % outgoing.length;
                const next = outgoing[nextIndex];
                if (!next) break;
                current = { edgeId: next.edgeId, from: current.to, to: next.neighborId };
            }

            if (!closed || faceNodes.length < 3) continue;
            let signedArea = 0;
            for (let index = 0; index < faceNodes.length; index += 1) {
                const currentNode = nodes.get(faceNodes[index]!);
                const nextNode = nodes.get(faceNodes[(index + 1) % faceNodes.length]!);
                if (!currentNode || !nextNode) {
                    signedArea = 0;
                    break;
                }
                signedArea += currentNode.point.x * nextNode.point.y - nextNode.point.x * currentNode.point.y;
            }
            signedArea /= 2;

            if (signedArea > 1e-9) {
                faces.push({
                    id: `face-${faces.length}`,
                    nodes: faceNodes,
                    edges: faceEdges,
                });
            }
        }
    }
    return faces;
};